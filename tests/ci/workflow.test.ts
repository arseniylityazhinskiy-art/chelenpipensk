import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Контракт CI-воркфлоу. Проверки намеренно текстовые: файл читается как есть,
 * без YAML-парсера и без дополнительных зависимостей.
 */
const WORKFLOW_PATH = join(process.cwd(), ".github", "workflows", "ci.yml");
const workflow = readFileSync(WORKFLOW_PATH, "utf8");

/** Возвращает текст job-блока: от строки `  <name>:` до следующего job-заголовка. */
function jobBlock(name: string): string {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line === `  ${name}:`);

  if (start === -1) throw new Error(`В ci.yml нет job "${name}".`);

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}[A-Za-z_][\w-]*:/.test(line));
  const block = end === -1 ? rest : rest.slice(0, end);

  return [lines[start], ...block].join("\n");
}

describe("CI-воркфлоу", () => {
  it("запускается на push и на pull request в main", () => {
    expect(workflow).toMatch(/^on:\n {2}push:/m);
    expect(workflow).toContain("pull_request:");
    expect(workflow).toContain("branches: [main]");
  });

  it("состоит из трёх job: checks, integration, guard", () => {
    const jobs = ["checks", "integration", "guard"].map(jobBlock);

    for (const [index, job] of jobs.entries()) {
      expect(job, `job ${index}`).toMatch(/^ {2}(checks|integration|guard):/m);
    }
  });

  it("integration зависит от checks", () => {
    expect(jobBlock("integration")).toContain("needs: checks");
  });

  it("guard ждёт оба job и выполняется всегда", () => {
    const guard = jobBlock("guard");

    expect(guard).toContain("needs: [checks, integration]");
    expect(guard).toContain("if: always()");
  });

  it("guard падает при любом статусе, кроме success", () => {
    const guard = jobBlock("guard");

    expect(guard).toContain('if [ "$CHECKS_RESULT" != "success" ]');
    expect(guard).toContain('if [ "$INTEGRATION_RESULT" != "success" ]');
    expect(guard).toContain("exit 1");
    // Маскировка ошибок запрещена: guard не должен «прощать» падение предыдущих job.
    expect(guard).not.toContain("continue-on-error");
    expect(guard).not.toContain("|| true");
  });

  it("интеграционные тесты идут на временном PostgreSQL, а не на реальной базе", () => {
    const integration = jobBlock("integration");

    expect(integration).toContain("image: postgres:16");
    expect(integration).toContain("PGHOST: 127.0.0.1");
    expect(integration).toContain("PGDATABASE: chelenpipensk_test");
    expect(integration).toContain('ALLOW_INTEGRATION_TESTS: "1"');
  });

  it("не использует секреты репозитория и production-команды", () => {
    expect(workflow).not.toMatch(/secrets\./);
    expect(workflow).not.toContain("db:deploy");
    expect(workflow).not.toContain("db:apply-grants");
    expect(workflow).toContain("permissions:\n  contents: read");
  });

  it("удаляет временную базу даже при падении тестов", () => {
    const integration = jobBlock("integration");

    expect(integration).toContain("name: Drop test database if it still exists");
    expect(integration).toMatch(/name: Drop test database if it still exists\n {8}if: always\(\)/);
    expect(integration).toContain("node scripts/db/drop-test-database.mjs");
  });
});
