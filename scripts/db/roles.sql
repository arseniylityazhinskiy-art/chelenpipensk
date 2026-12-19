-- Роль приложения «ЧленПипенск».
--
-- Выполняется один раз на кластер ДО применения миграций: миграция
-- 202612160001_auth_rate_limits.sql выдаёт права этой роли.
--
-- Скрипт идемпотентен и приводит роль к целевым атрибутам: если роль уже
-- существует (например, создана предыдущим развёртыванием или вручную),
-- она не остаётся небезопасной. Нужны права суперпользователя.
--
-- Пароль роли задаётся отдельно оператором и не хранится в репозитории:
--   ALTER ROLE chelenpipensk_app WITH PASSWORD '<пароль из хранилища секретов>';
--
-- Приложение подключается этой ролью; роль postgres/superuser
-- используется только для развёртывания и обслуживания.

DO $roles$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chelenpipensk_app') THEN
        CREATE ROLE chelenpipensk_app;
    END IF;
END;
$roles$;

ALTER ROLE chelenpipensk_app
    LOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOREPLICATION
    NOBYPASSRLS;
