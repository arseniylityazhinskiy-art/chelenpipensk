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
| `checks` | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (207 unit-тестов + контракт CI), `npm run build` | — |
| `integration` | временный контейнер `postgres:16`, `npm run test:integration` (44 теста), шаг очистки базы `if: always()` | `needs: checks` |
| `guard` | проверяет, что оба job завершились **строго** со статусом `success` | `needs: [checks, integration]`, `if: always()` |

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
