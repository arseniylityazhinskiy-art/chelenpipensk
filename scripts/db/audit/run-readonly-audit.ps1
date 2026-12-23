#Requires -Version 5.1
<#
.SYNOPSIS
    Read-only аудит production-базы Neon (PostgreSQL 16) перед backup и очисткой.

.DESCRIPTION
    Запускает scripts/db/audit/production-readonly-audit.sql через psql и сохраняет
    лог ВНЕ репозитория. Скрипт не создаёт backup, не запускает миграции и не меняет
    данные: сессия принудительно переводится в режим только чтения
    (PGOPTIONS default_transaction_read_only=on + BEGIN READ ONLY в самом SQL).

    Пароль не запрашивается и не печатается. Используйте pgpass.conf
    (%APPDATA%\postgresql\pgpass.conf) либо ввод по запросу psql. Не задавайте
    PGPASSWORD через setx и не вставляйте пароль в командную строку.

.PARAMETER RepoRoot
    Корень репозитория. По умолчанию — три уровня выше этого скрипта.

.PARAMETER OutDir
    Каталог для логов вне репозитория. По умолчанию: $HOME\chelenpipensk-audit.

.PARAMETER AllowPooler
    Разрешить pooler-хост. По умолчанию pooler запрещён: для аудита и backup
    нужен direct-хост (без "-pooler" в имени).

.EXAMPLE
    $env:PGHOST     = 'ep-xxxxxxxx.eu-central-1.aws.neon.tech'  # direct, без -pooler
    $env:PGPORT     = '5432'
    $env:PGDATABASE = 'neondb'
    $env:PGUSER     = 'neondb_owner'                            # владелец, не chelenpipensk_app
    $env:PGSSLMODE  = 'require'
    .\scripts\db\audit\run-readonly-audit.ps1

.NOTES
    Коды возврата: 0 — расхождений не найдено, 1 — есть findings (ERROR в логе
    или несовпадение хеша каталога), 2 — не выполнены предпосылки (нет psql,
    не заданы переменные, pooler-хост).
#>
[CmdletBinding()]
param(
    [string]$RepoRoot = '',
    [string]$OutDir = '',
    [switch]$AllowPooler
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
    Write-Host "ОШИБКА: $Message" -ForegroundColor Red
    exit 2
}

if (-not $RepoRoot) {
    $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
}
if (-not $OutDir) {
    $OutDir = Join-Path $HOME 'chelenpipensk-audit'
}

$sqlFile     = Join-Path $RepoRoot 'scripts\db\audit\production-readonly-audit.sql'
$catalogFile = Join-Path $RepoRoot 'lib\catalog.json'
$approvedHash = '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7'

if (-not (Test-Path -LiteralPath $sqlFile))     { Fail "не найден SQL-файл аудита: $sqlFile" }
if (-not (Test-Path -LiteralPath $catalogFile)) { Fail "не найден файл каталога: $catalogFile" }

foreach ($name in @('PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER')) {
    $value = [Environment]::GetEnvironmentVariable($name)
    if ([string]::IsNullOrWhiteSpace($value)) {
        Fail "не задана переменная окружения $name"
    }
}

if ($env:PGHOST -match '-pooler') {
    if (-not $AllowPooler) {
        Fail ("PGHOST указывает на pooler-хост ($($env:PGHOST)). " +
              'Для аудита и backup нужен direct-хост: возьмите в Neon строку без "-pooler" ' +
              'или запустите с -AllowPooler, если это осознанное решение.')
    }
    Write-Warning 'Аудит выполняется через pooler-хост: для сверки схемы это допустимо, для backup — нет.'
}

if ([string]::IsNullOrWhiteSpace($env:PGSSLMODE)) {
    Write-Warning 'PGSSLMODE не задан. Neon требует SSL: рекомендуется $env:PGSSLMODE = ''require''.'
}

$psqlCommand = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psqlCommand) {
    Fail ('psql не найден в PATH. Установите PostgreSQL 16 (Command Line Tools) и добавьте ' +
          'C:\Program Files\PostgreSQL\16\bin в PATH текущей сессии.')
}

$psqlVersion = (& $psqlCommand.Source --version) 2>&1
Write-Host "Клиент: $psqlVersion"
if ("$psqlVersion" -notmatch '16\.') {
    Write-Warning 'Ожидается клиент PostgreSQL 16.x: проверки рассчитаны на сервер 16.'
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp   = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$logFile = Join-Path $OutDir "neon-readonly-audit-$stamp.log"

Write-Host ''
Write-Host '=== ПАРАМЕТРЫ ПОДКЛЮЧЕНИЯ (без пароля) ==='
Write-Host "PGHOST=$env:PGHOST"
Write-Host "PGPORT=$env:PGPORT"
Write-Host "PGDATABASE=$env:PGDATABASE"
Write-Host "PGUSER=$env:PGUSER"
Write-Host "PGSSLMODE=$($env:PGSSLMODE)"
Write-Host "SQL: $sqlFile"
Write-Host "Лог: $logFile"
Write-Host ''

$oldPgOptions = $env:PGOPTIONS
$oldClientEncoding = $env:PGCLIENTENCODING
$exitCode = 0

try {
    # Дополнительная страховка: любая попытка записи в этой сессии завершится ошибкой.
    $env:PGOPTIONS = '-c default_transaction_read_only=on -c statement_timeout=120000 -c lock_timeout=5000'
    $env:PGCLIENTENCODING = 'UTF8'

    Push-Location -LiteralPath $RepoRoot
    try {
        & $psqlCommand.Source --no-psqlrc -X -v ON_ERROR_STOP=0 -P pager=off --file $sqlFile 2>&1 |
            Tee-Object -FilePath $logFile
        $exitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
}
finally {
    $env:PGOPTIONS = $oldPgOptions
    $env:PGCLIENTENCODING = $oldClientEncoding
}

$errorLines = @()
if (Test-Path -LiteralPath $logFile) {
    $errorLines = @(Select-String -LiteralPath $logFile -Pattern 'ERROR:|FATAL:|psql: error:')
}
$fatalLines = @($errorLines | Where-Object { $_.Line -match 'FATAL:|psql: error:' })

$actualHash = (Get-FileHash -LiteralPath $catalogFile -Algorithm SHA256).Hash.ToLowerInvariant()

# Проверка окончаний строк: при core.autocrlf=true рабочий файл на Windows
# получает CRLF, и SHA-256 перестаёт совпадать с утверждённым (это не дрейф каталога).
$hasCrlf = $false
$bytes = [IO.File]::ReadAllBytes($catalogFile)
for ($i = 0; $i -lt ($bytes.Length - 1); $i++) {
    if ($bytes[$i] -eq 13 -and $bytes[$i + 1] -eq 10) { $hasCrlf = $true; break }
}

Write-Host ''
Write-Host '=== ИТОГ АУДИТА ==='
Write-Host "psql exit code: $exitCode"
Write-Host "Строк с ERROR/FATAL в логе: $($errorLines.Count)"
Write-Host "SHA-256 lib/catalog.json: $actualHash"
Write-Host "Утверждённый content_hash: $approvedHash"

if ($actualHash -ne $approvedHash) {
    Write-Warning 'Хеш файла каталога не совпадает с утверждённым.'
    if ($hasCrlf) {
        Write-Warning ('В рабочем файле найдены CRLF. Это следствие core.autocrlf=true на Windows, ' +
                       'а не изменение каталога: сверяйтесь со значением в БД и с константой выше. ' +
                       'Для точной проверки: git config core.autocrlf false + повторный checkout.')
    }
    else {
        Write-Warning 'CRLF не обнаружены: файл каталога действительно отличается от утверждённого.'
    }
}

if ($fatalLines.Count -gt 0) {
    Write-Host 'КРИТИЧНО: подключение или сессия завершились ошибкой (FATAL). Смотрите лог.' -ForegroundColor Red
    exit 2
}

if ($errorLines.Count -gt 0 -or $actualHash -ne $approvedHash) {
    Write-Host 'Есть findings. Разберите лог по разделам SECTION ... и не переходите к backup/очистке без решения владельца.' -ForegroundColor Yellow
    exit 1
}

Write-Host 'Findings не обнаружены (ожидаемые значения: 13 таблиц, 16 FK, 34 индекса, 39 CHECK, каталог 1.5).' -ForegroundColor Green
Write-Host 'Передайте лог владельцу. Пароль в лог не попадает.'
exit 0
