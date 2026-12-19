import { describe, expect, it } from "vitest";
import {
  GRANTS_CONFIRMATION_VARIABLE,
  SYSTEM_DATABASES,
  assertGrantsConfirmation,
  readGrantsTarget,
} from "../../scripts/db/apply-grants";

const PASSWORD = "top-secret-value";

const VALID_ENV = {
  PGHOST: "127.0.0.1",
  PGPORT: "5432",
  PGDATABASE: "chelenpipensk",
  PGUSER: "postgres",
  PGPASSWORD: PASSWORD,
};

function caught(run: () => void): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("Ожидалась ошибка, но проверка прошла успешно.");
}

describe("подтверждение применения ролей и прав", () => {
  it("требует явного CONFIRM_DB_GRANTS=1", () => {
    expect(caught(() => assertGrantsConfirmation(VALID_ENV))).toMatch(
      new RegExp(`${GRANTS_CONFIRMATION_VARIABLE}=1`),
    );
  });

  it("не принимает похожие значения вместо 1", () => {
    for (const value of ["true", "yes", "0", "", " 1"]) {
      expect(() => assertGrantsConfirmation({ [GRANTS_CONFIRMATION_VARIABLE]: value })).toThrow();
    }
  });

  it("пропускает только точное значение 1", () => {
    expect(() => assertGrantsConfirmation({ [GRANTS_CONFIRMATION_VARIABLE]: "1" })).not.toThrow();
  });

  it("не раскрывает пароль подключения в отказе", () => {
    const message = caught(() => assertGrantsConfirmation(VALID_ENV));

    expect(message).not.toContain(PASSWORD);
  });
});

describe("проверка целевой базы", () => {
  it("отклоняет служебные базы кластера", () => {
    for (const database of SYSTEM_DATABASES) {
      const message = caught(() => readGrantsTarget({ ...VALID_ENV, PGDATABASE: database }));

      expect(message).toMatch(/служебная база/);
      expect(message).toContain(database);
    }
  });

  it("отклоняет служебную базу в любом регистре", () => {
    expect(() => readGrantsTarget({ ...VALID_ENV, PGDATABASE: "TEMPLATE1" })).toThrow(/служебная база/);
  });

  it("требует имя базы и остальные параметры подключения", () => {
    expect(caught(() => readGrantsTarget({ ...VALID_ENV, PGDATABASE: "  " }))).toMatch(/PGDATABASE/);
    expect(caught(() => readGrantsTarget({ ...VALID_ENV, PGHOST: "" }))).toMatch(/PGHOST/);
    expect(caught(() => readGrantsTarget({ ...VALID_ENV, PGPORT: "abc" }))).toMatch(/PGPORT/);
    expect(caught(() => readGrantsTarget({ ...VALID_ENV, PGUSER: "" }))).toMatch(/PGUSER/);
    expect(caught(() => readGrantsTarget({ ...VALID_ENV, PGPASSWORD: "" }))).toMatch(/PGPASSWORD/);
  });

  it("принимает базу приложения и временную тестовую базу", () => {
    expect(readGrantsTarget(VALID_ENV).database).toBe("chelenpipensk");
    expect(readGrantsTarget({ ...VALID_ENV, PGDATABASE: "chelenpipensk_test_grants" }).database).toBe(
      "chelenpipensk_test_grants",
    );
  });

  it("не раскрывает пароль в сообщениях об ошибках конфигурации", () => {
    const message = caught(() => readGrantsTarget({ ...VALID_ENV, PGDATABASE: "" }));

    expect(message).not.toContain(PASSWORD);
  });
});
