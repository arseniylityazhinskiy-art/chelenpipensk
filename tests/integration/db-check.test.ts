import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/db-check/route";

const URL = "http://localhost/api/db-check";

describe("диагностика базы на реальной тестовой базе", () => {
  it("публично отдаёт только ok, а по токену — подробности", async () => {
    const publicResponse = await GET(new Request(URL));
    const publicBody = await publicResponse.json() as Record<string, unknown>;

    expect(publicResponse.status).toBe(200);
    expect(Object.keys(publicBody).sort()).toEqual(["checkedAt", "ok"]);
    expect(publicBody.ok).toBe(true);

    vi.stubEnv("DB_CHECK_TOKEN", "integration-db-check-token");
    try {
      const detailedResponse = await GET(
        new Request(URL, { headers: { authorization: "Bearer integration-db-check-token" } }),
      );
      const detailedBody = await detailedResponse.json() as Record<string, unknown>;

      expect(detailedResponse.status).toBe(200);
      expect(detailedBody).toMatchObject({
        ok: true,
        stale: false,
        checks: { database: true, catalogVersion15: true },
      });
      expect(detailedBody.error).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
