
const STORAGE_KEY = "chelenpipensk_packs_v1";

export function getPackCount(): number {
  if (typeof window === "undefined") return 0;

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return 0;

    const count = Number(saved);

    return Number.isInteger(count) && count > 0 ? count : 0;
  } catch {
    return 0;
  }
}

export function savePackCount(count: number): void {
  if (typeof window === "undefined") return;

  const safeCount = Math.max(0, Math.floor(count));

  try {
    window.localStorage.setItem(STORAGE_KEY, String(safeCount));
  } catch {
    // Local demo storage may be disabled; rendering must remain usable.
  }
}

export function addPacks(amount: number): void {
  if (!Number.isInteger(amount) || amount <= 0) return;

  savePackCount(getPackCount() + amount);
}

export function openPack(): boolean {
  const count = getPackCount();

  if (count <= 0) return false;

  savePackCount(count - 1);
  return true;
}
