import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";

function leafPaths(tree: unknown, prefix = ""): string[] {
  if (typeof tree === "string") return prefix ? [prefix] : [];
  if (tree == null || typeof tree !== "object") return [];
  return Object.entries(tree as Record<string, unknown>).flatMap(([key, value]) =>
    leafPaths(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe("message catalog parity", () => {
  it("en and es expose the same leaf keys", () => {
    const enKeys = leafPaths(en).sort();
    const esKeys = leafPaths(es).sort();
    expect(esKeys).toEqual(enKeys);
  });

  it("Spanish catalog has no empty strings where English has content", () => {
    const enKeys = leafPaths(en);
    for (const key of enKeys) {
      const parts = key.split(".");
      let enCur: unknown = en;
      let esCur: unknown = es;
      for (const part of parts) {
        enCur = (enCur as Record<string, unknown>)[part];
        esCur = (esCur as Record<string, unknown>)[part];
      }
      if (typeof enCur === "string" && enCur.length > 0) {
        expect(typeof esCur).toBe("string");
        expect((esCur as string).length).toBeGreaterThan(0);
      }
    }
  });
});
