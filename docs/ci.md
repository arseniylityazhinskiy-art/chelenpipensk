# CI и защита ветки `main`

Воркфлоу: `.github/workflows/ci.yml`. Запускается на каждый push в любую ветку
и на каждый pull request в `main`.

## Схема job

```
push / pull_request
        │
        ▼
  checks  (Lint, types, unit tests, build)
        │  needs: checks — при падении integration не запускается
        ▼
  integration  (Integration tests, PostgreSQL 16)
        │
        ▼
  guard  (CI guard, if: always(), needs: [checks, integration])
```

| Job | Что делает | Зависимость |
|---|---|---|
| `checks` | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (все unit-тесты + контракт CI), `npm run build` | — |
| `integration` | временный контейнер `postgres:16`, `npm run test:integration`, шаг очистки базы `if: always()` | `needs: checks` |
| `guard` | проверяет, что оба job завершились **строго** со статусом `success` | `needs: [checks, integration]`, `if: always()` |

Число тестов в таблице не фиксируется специально: оно растёт с каждой задачей.
Актуальные значения показывает вывод `npm test` / `npm run test:integration`
(на декабрь 2026 — 571 unit-тестов в 46 файлах и 108 интеграционных в 15 файлах).

## Как устроен `guard`

`guard` — единственная проверка, которую нужно требовать в branch protection.
Он не запускает тесты, а сводит результат остальных job:

```yaml
guard:
  if: always()
  needs: [checks, integration]
```

- `needs` даёт доступ к `needs.<job>.result`, поэтому guard видит реальный статус
  каждого job, а не «зелёный workflow из-за пропуска».
- `if: always()` обязателен: без него GitHub пропускает job, когда зависимость
  упала или была пропущена, и прогон мог бы остаться без итогового статуса.
- Успех — только строка `success`. Значения `failure`, `cancelled`, `skipped`
  считаются провалом, поэтому, например, сценарий «checks упал → integration
  пропущен» приводит к падению guard с обоими сообщениями:

```
::error::Job checks завершился со статусом 'failure'; требуется success.
::error::Job integration завершился со статусом 'skipped'; требуется success.
```

В job нет `continue-on-error` и `|| true` — они бы маскировали падения.
Контракт закреплён тестом `tests/ci/workflow.test.ts`, который проверяет
наличие guard, его `needs`, `if: always()`, реакцию на не-`success` и
отсутствие маскировки.

## Платформа: набор `tests/db/backup-scripts.test.ts`

`checks` выполняется на `ubuntu-latest`, и для этого набора Linux обязателен:
он проверяет Unix-скрипты `scripts/db/*.sh` — POSIX-права файлов (0600/0700),
GNU coreutils (`sha256sum`, `find -maxdepth`, `mapfile`) и shebang заглушек
`pg_dump`/`pg_restore`/`psql`.

- На Windows файл **целиком пропускается** (`POSIX_ONLY = process.platform === "win32"`):
  на NTFS у файла нет POSIX-битов (`fs.stat().mode` всегда 0666/0444), поэтому
  проверка прав не выполнима без подмены смысла, а Git Bash не даёт ожидаемого
  окружения. Пропуск печатает предупреждение и виден в сводке как `skipped` —
  он ничего не маскирует, но и не заменяет проверку. Полный прогон на Windows —
  в WSL: `npm test`.
- На Linux пропуска нет: файл выполняется всегда, падение означает реальную
  ошибку. Условие платформенное, поэтому CI-контракт (`tests/ci/workflow.test.ts`)
  и сам воркфлоу менять не требуется; `guard` по-прежнему требует `success`.

Ошибки запуска скриптов больше не выглядят как код возврата `-1`: при
`spawnSync().error` или завершении сигналом хелпер `runScript()` бросает
исключение с текстом ошибки, а не молча возвращает статус.

### Окончания строк

`.gitattributes` фиксирует `eol=lf` для `*.sh` и `*.sql` и `eol=crlf` для `*.bat`.
Без этого Git for Windows при `core.autocrlf=true` выгружает `scripts/db/*.sh`
с CRLF, и `npm run db:backup|db:restore|db:verify-backup` падают на
`$'\r': command not found`. Все `.sh` и `.sql` в репозитории уже хранятся с LF,
поэтому правило никого не перенормализует; канон приводится только для
`tools/battle-prototype/start-windows.bat`.

## Локальные команды проверки

Тот же набор, что выполняет CI (запускать из корня репозитория, Node 22+):

```bash
npm ci                          # строго по package-lock.json
npm run lint                    # eslint
npx tsc --noEmit                # типы (в CI — npm run typecheck)
npm test                        # unit-тесты + контракт CI
npm run build                   # сборка Next.js
```

Интеграционные тесты требуют отдельного PostgreSQL и явного разрешения:

```bash
# PostgreSQL 16 на 127.0.0.1, база chelenpipensk_test создаётся и удаляется тестами
export ALLOW_INTEGRATION_TESTS=1 \
       PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres \
       PGDATABASE=chelenpipensk_test
npm run test:integration
```

- Без `ALLOW_INTEGRATION_TESTS=1` набор падает намеренно — тесты не должны
  случайно подключаться к рабочей базе.
- `npm run build` обновляет автогенерируемый `next-env.d.ts`; если он не менялся
  по смыслу, верните его (`git checkout -- next-env.d.ts`), чтобы коммит не
  содержал шума. То же относится к блоку `nextjs-agent-rules` в `AGENTS.md`.
- На Windows: unit-тесты идут как обычно, набор `tests/db/backup-scripts.test.ts`
  пропускается с предупреждением (см. выше), для остальных проверок используйте
  WSL — `bash`-скрипты и интеграционные тесты рассчитаны на Unix.

## Очистка временных баз

`integration` создаёт базу `chelenpipensk_test` в одноразовом контейнере:

1. `globalSetup` создаёт базу (`TEMPLATE template0`) и удаляет её в teardown;
2. шаг `Drop test database if it still exists` с `if: always()` выполняется даже
   при падении, отмене или аварийном завершении Vitest — он удаляет и основную
   базу, и вспомогательные `chelenpipensk_test_*`;
3. контейнер уничтожается вместе с job.

## Секреты и реальные базы

- Воркфлоу не обращается к `secrets.*`: в файле нет ни одной ссылки, это же
  проверяет тест контракта.
- `permissions: contents: read` — токену не нужны права записи.
- Учётные данные PostgreSQL одноразовые (`postgres`/`postgres`), сервер доступен
  только по `127.0.0.1:5432` внутри job.
- Production-команды (`db:deploy`, `db:apply-grants`) в CI не запускаются: они
  требуют явного подтверждения и меняют реальную базу, а тест контракта следит,
  чтобы они не появились в воркфлоу.
- `build` не требует доступа к базе; интеграционные тесты защищены
  `ALLOW_INTEGRATION_TESTS=1` и проверкой имени базы (см. `docs/database-deployment.md`).

## Рекомендуемая настройка Branch Protection для `main`

Требуемый статус — один: **`CI guard`**. Отдельные `checks`/`integration`
требовать не нужно (они уже внутри guard), иначе легко получить «зелёный merge»
при пропущенном job.

Через GitHub UI:

1. `Settings` → `Branches` → `Add branch protection rule` (или `Rulesets` → `New ruleset` → `Target: main`).
2. Branch name pattern: `main`.
3. Включить:
   - **Require a pull request before merging** (минимум 1 approve, если работаете не один);
   - **Require status checks to pass before merging** → добавить обязательный статус `CI guard`;
   - **Require branches to be up to date before merging**;
   - **Do not allow bypassing the above settings** (в том числе для администраторов);
   - **Block force pushes**;
   - **Restrict deletions**.
4. Прямой push в `main` запрещается самой комбинацией «Require a pull request» +
   «Block force pushes» + ограничение списка тех, кто может пушить.

Через `gh` (после появления хотя бы одного прогона с guard):

```bash
gh api --method PUT repos/:owner/:repo/branches/main/protection \
  -H "Accept: application/vnd.github+json" \
  -f "required_status_checks[strict]=true" \
  -f "required_status_checks[contexts][]=CI guard" \
  -f "enforce_admins=true" \
  -f "required_pull_request_reviews[required_approving_review_count]=1" \
  -f "restrictions=" \
  -F "allow_force_pushes=false" \
  -F "allow_deletions=false"
```

Проверить результат:

```bash
gh api repos/:owner/:repo/branches/main/protection --jq '{
  checks: .required_status_checks.contexts,
  strict: .required_status_checks.strict,
  admins: .enforce_admins.enabled,
  forcePush: .allow_force_pushes.enabled
}'
```

Порядок включения: сначала должен появиться хотя бы один зелёный прогон с job
`CI guard`, иначе GitHub не даст выбрать этот статус в списке обязательных.
