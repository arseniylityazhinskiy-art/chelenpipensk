import { describe, expect, it } from "vitest";
import { isSignedOutInitData, rememberSignedOutInitData } from "@/lib/auth/client-logout-guard";

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe("client logout initData guard", () => {
  it("blocks retry of the same initData after logout", async () => {
    const storage = createStorage();
    const initData = "signed-telegram-payload";

    await rememberSignedOutInitData(initData, storage);

    expect(await isSignedOutInitData(initData, storage)).toBe(true);
  });

  it("allows a different initData on a later Mini App launch and clears the old marker", async () => {
    const storage = createStorage();
    await rememberSignedOutInitData("previous-launch-payload", storage);

    expect(await isSignedOutInitData("new-launch-payload", storage)).toBe(false);
    expect(storage.getItem("nashi-ludi:signed-out-init-data-sha256")).toBeNull();
  });

  it("blocks the same payload across reloads using only its digest in session storage", async () => {
    const storage = createStorage();
    await rememberSignedOutInitData("payload-that-must-not-be-stored", storage);
    const stored = storage.getItem("nashi-ludi:signed-out-init-data-sha256");

    expect(stored).toMatch(/^[a-f0-9]{64}$/);
    expect(stored).not.toContain("payload-that-must-not-be-stored");
    expect(await isSignedOutInitData("payload-that-must-not-be-stored", storage)).toBe(true);
  });
});
