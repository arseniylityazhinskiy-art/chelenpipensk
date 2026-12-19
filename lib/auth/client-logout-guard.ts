const STORAGE_KEY = "nashi-ludi:signed-out-init-data-sha256";
let blockedInitData: string | null = null;

async function fingerprint(initData: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(initData));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function rememberSignedOutInitData(
  initData: string,
  storage?: Pick<Storage, "setItem">,
): Promise<void> {
  if (!initData) return;
  blockedInitData = initData;
  try {
    const value = await fingerprint(initData);
    if (value) storage?.setItem(STORAGE_KEY, value);
  } catch {
    // The in-memory guard still prevents retrying this payload in the current app instance.
  }
}

export async function isSignedOutInitData(
  initData: string,
  storage?: Pick<Storage, "getItem" | "removeItem">,
): Promise<boolean> {
  if (!initData) return false;
  if (blockedInitData === initData) return true;

  try {
    const storedFingerprint = storage?.getItem(STORAGE_KEY);
    if (!storedFingerprint) return false;
    const currentFingerprint = await fingerprint(initData);
    if (currentFingerprint === storedFingerprint) return true;
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Storage is best-effort; do not prevent normal authentication when unavailable.
  }
  return false;
}
