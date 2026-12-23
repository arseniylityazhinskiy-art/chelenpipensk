-- Роль приложения «ЧленПипенск».
--
-- Выполняется один раз на кластер ДО применения миграций: миграция
-- 202612160001_auth_rate_limits.sql выдаёт права этой роли.
--
-- Скрипт идемпотентен и рассчитан на управляемый PostgreSQL (Neon), где
-- суперпользователя нет:
--   * роль создаётся сразу с безопасными атрибутами
--     (LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS) —
--     CREATE ROLE с этими значениями доступен роли с правом CREATEROLE;
--   * атрибуты SUPERUSER, REPLICATION и BYPASSRLS вправе менять только
--     суперпользователь, поэтому для не-суперпользователя ALTER ROLE с этими
--     атрибутами не выполняется никогда;
--   * если роль уже существует с небезопасными атрибутами, развёртывание
--     останавливается с понятным сообщением: тихо продолжать работу с
--     небезопасной ролью запрещено.
--
-- Нужны права: CREATEROLE, если роль ещё не создана. Владелец базы (роль
-- развёртывания в Neon) эти права имеет.
--
-- Пароль роли задаётся отдельно оператором и не хранится в репозитории:
--   ALTER ROLE chelenpipensk_app WITH PASSWORD '<пароль из хранилища секретов>';
--
-- Приложение подключается только этой ролью; роль развёртывания приложением
-- не используется.

DO $roles$
DECLARE
    deployer_is_super boolean;
    app_role record;
BEGIN
    SELECT rolsuper INTO deployer_is_super FROM pg_roles WHERE rolname = current_user;

    SELECT rolsuper, rolcanlogin, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
      INTO app_role
      FROM pg_roles
     WHERE rolname = 'chelenpipensk_app';

    -- Роли нет: создаём сразу безопасной. Отдельный ALTER ROLE не нужен,
    -- поэтому суперпользователь не требуется.
    IF NOT FOUND THEN
        CREATE ROLE chelenpipensk_app
            LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
        RETURN;
    END IF;

    -- Роль есть. Атрибуты, доступные только суперпользователю, проверяем до
    -- любых ALTER ROLE: не-суперпользователь их изменить не может.
    IF app_role.rolsuper OR app_role.rolreplication OR app_role.rolbypassrls THEN
        IF NOT deployer_is_super THEN
            RAISE EXCEPTION
                'Роль chelenpipensk_app небезопасна: у неё есть атрибуты, которые может снять только суперпользователь'
                USING DETAIL = format(
                    'superuser=%s, replication=%s, bypassrls=%s; текущая роль %s суперпользователем не является',
                    app_role.rolsuper, app_role.rolreplication, app_role.rolbypassrls, current_user
                ),
                HINT = 'Выполните под суперпользователем: ALTER ROLE chelenpipensk_app NOSUPERUSER NOREPLICATION NOBYPASSRLS;';
        END IF;

        ALTER ROLE chelenpipensk_app NOSUPERUSER NOREPLICATION NOBYPASSRLS;
    END IF;

    -- Остальные атрибуты не требуют суперпользователя: приводим их к целевым.
    IF NOT app_role.rolcanlogin OR app_role.rolcreatedb OR app_role.rolcreaterole THEN
        ALTER ROLE chelenpipensk_app LOGIN NOCREATEDB NOCREATEROLE;
    END IF;
END
$roles$;
