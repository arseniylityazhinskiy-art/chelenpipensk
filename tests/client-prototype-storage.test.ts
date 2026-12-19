import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addCardToCollection,
  getCollection,
  saveCollection,
  type OwnedCard,
} from "../lib/collection";
import { addPacks, getPackCount, openPack, savePackCount } from "../lib/packs";

// These tests cover the localStorage client prototype only, not server-owned game state.
function createIsolatedStorage() {
  const values = new Map<string, string>();

  return {
    values,
    storage: {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, String(value));
      },
      removeItem(key: string) {
        values.delete(key);
      },
      clear() {
        values.clear();
      },
    },
  };
}

let previousWindow: PropertyDescriptor | undefined;
let isolatedValues: Map<string, string>;

beforeEach(() => {
  previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const isolated = createIsolatedStorage();
  isolatedValues = isolated.values;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: isolated.storage },
  });
});

afterEach(() => {
  if (previousWindow) {
    Object.defineProperty(globalThis, "window", previousWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

describe("client prototype pack storage", () => {
  it("returns zero when no pack count is stored", () => {
    expect(getPackCount()).toBe(0);
  });

  it.each(["not-a-number", "0", "-2", "1.5"]) (
    "treats invalid or non-positive stored pack count %s as zero",
    (saved) => {
      isolatedValues.set("chelenpipensk_packs_v1", saved);
      expect(getPackCount()).toBe(0);
    },
  );

  it("floors saved counts and clamps negative counts to zero", () => {
    savePackCount(3.9);
    expect(getPackCount()).toBe(3);

    savePackCount(-4);
    expect(getPackCount()).toBe(0);
  });

  it("adds only positive integer pack amounts", () => {
    addPacks(2);
    addPacks(0);
    addPacks(-1);
    addPacks(1.5);
    addPacks(Number.NaN);

    expect(getPackCount()).toBe(2);
  });

  it("opens one pack when available and refuses when empty", () => {
    savePackCount(1);

    expect(openPack()).toBe(true);
    expect(getPackCount()).toBe(0);
    expect(openPack()).toBe(false);
    expect(getPackCount()).toBe(0);
  });

  it("keeps the UI storage snapshot safe when browser storage is blocked", () => {
    const originalStorage = window.localStorage;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem() { throw new DOMException("Storage is disabled", "SecurityError"); },
        setItem() { throw new DOMException("Storage is disabled", "SecurityError"); },
      },
    });

    try {
      expect(getPackCount()).toBe(0);
      expect(() => addPacks(1)).not.toThrow();
      expect(() => saveCollection([{ cardId: "C001", quantity: 1 }])).not.toThrow();
    } finally {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: originalStorage,
      });
    }
  });
});

describe("client prototype collection storage", () => {
  it("returns an empty collection when storage is missing, invalid JSON, or not an array", () => {
    expect(getCollection()).toEqual([]);

    isolatedValues.set("chelenpipensk_collection_v1", "{");
    expect(getCollection()).toEqual([]);

    isolatedValues.set("chelenpipensk_collection_v1", JSON.stringify({ cardId: "C001" }));
    expect(getCollection()).toEqual([]);
  });

  it("filters malformed entries and keeps valid positive integer quantities", () => {
    isolatedValues.set(
      "chelenpipensk_collection_v1",
      JSON.stringify([
        { cardId: "C001", quantity: 2 },
        { cardId: "C002", quantity: 0 },
        { cardId: "C003", quantity: 1.5 },
        { cardId: 7, quantity: 1 },
        null,
      ]),
    );

    expect(getCollection()).toEqual([{ cardId: "C001", quantity: 2 }]);
  });

  it("saves and reads collection data in the isolated store", () => {
    const collection: OwnedCard[] = [{ cardId: "C001", quantity: 2 }];

    saveCollection(collection);

    expect(getCollection()).toEqual(collection);
    expect(isolatedValues.has("chelenpipensk_collection_v1")).toBe(true);
  });

  it("increments an existing card and adds a new card", () => {
    saveCollection([{ cardId: "C001", quantity: 1 }]);

    addCardToCollection("C001");
    addCardToCollection("C002");

    expect(getCollection()).toEqual([
      { cardId: "C001", quantity: 2 },
      { cardId: "C002", quantity: 1 },
    ]);
  });
});
