import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyRolesAndGrants } from "../../scripts/db/apply-grants";
import { APP_ROLE, deployDatabase, listDeploymentFiles } from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import {
  dropDatabase,
  maintenanceQuery,
  queryRows,
  recreateDatabase,
  toDeploymentTarget,
} from "./harness/database";

/**
 * Развёртывание в условиях управляемого PostgreSQL (Neon): разворачивающая
 * роль — владелец базы, но не суперпользователь.
 *
 * Проверяется, что `npm run db:deploy` и `npm run db:apply-grants` проходят без
 * SUPERUSER: роль приложения создаётся сразу безопасной, миграции и гранты
 * применяются владельцем схемы, повторный запуск идемпотентен.
 */

const SCRATCH_DATABASE = "chelenpipensk_test_neonowned";
const OWNER_ROLE = "chelenpipensk_test_neon_owner";
const OWNER_PASSWORD = randomBytes(18).toString("hex");

type TableOwner = { table: string; owner: string };

beforeAll(async () => {
  const config = assertSafeTestConfig();

  await maintenanceQuery(
    config,
    `DO $$
     BEGIN
       IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${OWNER_ROLE}') THEN
         CREATE ROLE ${OWNER_ROLE} LOGIN CREATEROLE PASSWORD '${OWNER_PASSWORD}';
       END IF;
     END
     $$;`,
  );

  // Владелец базы — не суперпользователь, как в Neon.
  await recreateDatabase(config, SCRATCH_DATABASE, { owner: OWNER_ROLE });
});

afterAll(async () => {
  const config = assertSafeTestConfig();
  await dropDatabase(config, SCRATCH_DATABASE).catch(() => {});
  await maintenanceQuery(config, `DROP ROLE IF EXISTS ${OWNER_ROLE}`).catch(() => {});
});

function ownerTarget() {
  return {
    ...toDeploymentTarget(assertSafeTestConfig(), SCRATCH_DATABASE),
    user: OWNER_ROLE,
    password: OWNER_PASSWORD,
  };
}

describe("развёртывание без суперпользователя (владелец базы с CREATEROLE)", () => {
  it("владелец базы не суперпользователь", async () => {
    const config = assertSafeTestConfig();
    const rows = await queryRows<{
      superuser: boolean;
      createRole: boolean;
      ownsDatabase: boolean;
      schemaOwner: string;
    }>(
      config,
      SCRATCH_DATABASE,
      `SELECT r.rolsuper AS superuser,
              r.rolcreaterole AS "createRole",
              pg_get_userbyid(d.datdba) = $1 AS "ownsDatabase",
              (SELECT pg_get_userbyid(n.nspowner) FROM pg_namespace n WHERE n.nspname = 'public') AS "schemaOwner"
         FROM pg_roles r, pg_database d
        WHERE r.rolname = $1 AND d.datname = $2`,
      [OWNER_ROLE, SCRATCH_DATABASE],
    );

    expect(rows[0]).toMatchObject({ superuser: false, createRole: true, ownsDatabase: true });
    // Начиная с PostgreSQL 15 схема public принадлежит роли pg_database_owner.
    expect(["pg_database_owner", OWNER_ROLE]).toContain(rows[0]?.schemaOwner);
  });

  it("разворачивает схему, роль приложения и права", async () => {
    const config = assertSafeTestConfig();
    const target = ownerTarget();

    const deployment = await deployDatabase(target);
    expect(deployment.migrations).toEqual(listDeploymentFiles());
    expect(deployment.catalogVersion).toBe("1.6");

    const tables = await queryRows<TableOwner>(
      config,
      SCRATCH_DATABASE,
      `SELECT c.relname AS "table", pg_get_userbyid(c.relowner) AS owner
         FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace
          AND c.relkind = 'r'
        ORDER BY c.relname`,
    );
    expect(tables).toHaveLength(13);
    expect(new Set(tables.map((row) => row.owner))).toEqual(new Set([OWNER_ROLE]));

    const role = await queryRows<{
      superuser: boolean;
      canLogin: boolean;
      createDb: boolean;
      createRole: boolean;
      replication: boolean;
      bypassRls: boolean;
    }>(
      config,
      SCRATCH_DATABASE,
      `SELECT rolsuper AS superuser,
              rolcanlogin AS "canLogin",
              rolcreatedb AS "createDb",
              rolcreaterole AS "createRole",
              rolreplication AS replication,
              rolbypassrls AS "bypassRls"
         FROM pg_roles WHERE rolname = $1`,
      [APP_ROLE],
    );
    expect(role[0]).toEqual({
      superuser: false,
      canLogin: true,
      createDb: false,
      createRole: false,
      replication: false,
      bypassRls: false,
    });

    const grants = await applyRolesAndGrants(target);
    expect(grants).toMatchObject({ database: SCRATCH_DATABASE, role: APP_ROLE, privilegesChecked: 20 });
    expect(grants.tables).toHaveLength(13);

    const privileges = await queryRows<{ allowed: boolean }>(
      config,
      SCRATCH_DATABASE,
      `SELECT has_table_privilege($1, 'public.players', 'SELECT') AS allowed`,
      [APP_ROLE],
    );
    expect(privileges[0]?.allowed).toBe(true);

    const forbidden = await queryRows<{ allowed: boolean }>(
      config,
      SCRATCH_DATABASE,
      `SELECT has_table_privilege($1, 'public.players', 'DELETE') AS allowed`,
      [APP_ROLE],
    );
    expect(forbidden[0]?.allowed).toBe(false);
  });

  it("повторный запуск ролей и прав идемпотентен", async () => {
    const target = ownerTarget();

    await expect(applyRolesAndGrants(target)).resolves.toMatchObject({ role: APP_ROLE });
    await expect(applyRolesAndGrants(target)).resolves.toMatchObject({ privilegesChecked: 20 });
  });
});
