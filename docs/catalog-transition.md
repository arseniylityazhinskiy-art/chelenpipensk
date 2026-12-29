# Переход действующей базы с 1.5 на 1.6

План для оператора после отдельного согласования. До завершения проверок
закройте доступ к игре, включая старые развёртывания и фоновые записи.
Сначала подготовьте единый кандидат с обеими миграциями и проверьте его
на изолированном восстановлении. Не запускайте полный deploy базы,
roles.sql или db:apply-grants на действующей установке.

## Отдельная роль

Старую роль с расширенными правами оставьте без изменений. На уровне проекта
выберите свободное имя. Если оно занято, остановитесь. Создайте роль только
через SQL под уполномоченным оператором, без создания через UI или API.

```sql
CREATE ROLE chelenpipensk_rc LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS PASSWORD NULL;
```

В транзакции с остановкой при первой ошибке выполните только строки GRANT
из scripts/db/grants.sql, заменив получателя chelenpipensk_app на chelenpipensk_rc.
Проверьте 14 команд, включая USAGE схемы. До фиксации проверьте результаты
следующих запросов. Ожидаются одна строка с true только для rolcanlogin и
usage_ok, затем 104 проверки и ноль расхождений на PostgreSQL 18.
На PostgreSQL 16 нет MAINTAIN, поэтому локально ожидается 91 проверка.
При отклонении откатите транзакцию. Членство даже через промежуточную роль,
включая neon_superuser, недопустимо.

```sql
SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls,
       has_schema_privilege(oid, 'public', 'USAGE') AS usage_ok,
       has_schema_privilege(oid, 'public', 'CREATE') AS schema_create,
       EXISTS (SELECT FROM pg_roles parent WHERE parent.oid <> r.oid
               AND pg_has_role(r.oid, parent.oid, 'MEMBER')) AS member
FROM pg_roles r WHERE rolname = 'chelenpipensk_rc';

WITH expected(tbl, rights) AS (VALUES
  ('players','SIU'), ('player_sessions','SIU'), ('player_wallets','SIU'),
  ('player_collection','SIU'), ('player_decks','SIU'), ('player_deck_cards','SID'),
  ('pack_openings','SI'), ('pack_transactions','SI'), ('catalog_releases','S'),
  ('auth_rate_limits','SIUD'), ('battle_sessions','SIU'),
  ('battle_actions','SI'), ('battle_rewards','SI')
), privileges(code, priv) AS (VALUES
  ('S','SELECT'), ('I','INSERT'), ('U','UPDATE'), ('D','DELETE'),
  ('T','TRUNCATE'), ('R','REFERENCES'), ('G','TRIGGER'), ('M','MAINTAIN')
), supported AS (
  SELECT * FROM privileges
  WHERE priv <> 'MAINTAIN' OR current_setting('server_version_num')::integer >= 170000
)
SELECT count(*) AS checks, count(*) FILTER (
  WHERE has_table_privilege('chelenpipensk_rc', 'public.' || tbl, priv)
        IS DISTINCT FROM (strpos(rights, code) > 0)
) AS mismatches FROM expected CROSS JOIN supported;
```

Если оператор вправе переключаться, проверьте чтение через SET LOCAL ROLE
chelenpipensk_rc и SELECT count(*) FROM public.player_collection в транзакции.
Не расширяйте членство ради проверки. Оператор задаёт уникальный пароль
из защищённого хранилища интерактивно через команду psql `\password chelenpipensk_rc`.
Проверьте вход и права самой роли. Не записывайте пароль в SQL, логи или репозиторий.

## Окно перехода и откат

1. После согласования окна остановите игровые записи и дождитесь завершения
   запросов. Убедитесь, что нет старых боёв waiting или active. Сделайте свежую
   резервную копию и подтвердите возможность восстановления.
2. Сверьте состояние с копией. Исходный ориентир — один игрок, C034 × 1,
   пустая колода, 19 наборов, одно открытие и две операции, без боёв и XP.
   При расхождении выясните причину до продолжения. Зафиксируйте идентификаторы,
   позиции, количества и историю. Проверьте SHA-256 версии 1.5
   `2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7`.
3. Из supabase/migrations выполните с ON_ERROR_STOP сначала
   `202612230001_catalog_1_6.sql`, затем `202612290001_player_catalog_1_6.sql`.
   У файлов отдельные транзакции. Проверьте обе регистрации и SHA-256 версии 1.6
   `27b5d3e396d08d6767be7f58901d608fc9db8ff33b217930014c9d33148ed8c7`
   по lib/catalog.json. Сравните строки с копией. Меняется только catalog_version
   коллекции и колод. Открытие остаётся на 1.5. Пустые и неполные колоды допустимы.
4. После отдельного разрешения на переключение роли замените вместе PGUSER и
   PGPASSWORD в Vercel для нового развёртывания. Опубликуйте единый кандидат
   при закрытом игровом доступе. Исключите трафик к старому коду.
5. Проверьте свежий /api/db-check с авторизацией после интервала 5 секунд
   (catalogVersion16 должен быть true). Публичный ответ содержит только ok и
   checkedAt и кешируется сервером 30 секунд. Через Telegram с доступом только
   проверяющего проверьте вход, профиль, C034, колоду и баланс без открытия
   пакетов и боёв. После сверки откройте доступ. XP только накапливается.
6. При сбое сохраняйте блокировку. Если перенос откатился, проверьте состояние
   1.5 с учётом возможной отдельной регистрации 1.6. После фиксации переноса
   восстановите проверенную копию в изоляции, согласуйте возврат базы, старой
   сборки и конфигурации вместе. При новых записях сначала сохраните их и
   согласуйте сверку и восстановление без потерь. Обратный массовый UPDATE
   недопустим. Повторите проверки перед возобновлением игры.
