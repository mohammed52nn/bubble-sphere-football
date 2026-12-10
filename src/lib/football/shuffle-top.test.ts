import { describe, expect, test } from "bun:test";
import { shuffleTop } from "./query-classify";

const items = Array.from({ length: 40 }, (_, i) => i);

describe("shuffleTop", () => {
  test("the first three stay on top, in order, and never more than n come back", () => {
    for (let run = 0; run < 30; run++) {
      const out = shuffleTop(items, 9);
      expect(out.slice(0, 3)).toEqual([0, 1, 2]);
      expect(out).toHaveLength(9);
      expect(new Set(out).size).toBe(9);
    }
  });

  test("with a pool, the varied part comes only from the best players after the first three", () => {
    for (let run = 0; run < 60; run++) {
      const out = shuffleTop(items, 9, 15);
      expect(out.slice(3).every((item) => item >= 3 && item < 15)).toBe(true);
      expect(new Set(out).size).toBe(9);
    }
  });

  test("without a pool anyone in the list can be drawn", () => {
    const seen = new Set<number>();
    for (let run = 0; run < 300; run++) for (const item of shuffleTop(items, 9)) seen.add(item);
    expect([...seen].some((item) => item >= 30)).toBe(true);
  });

  test("a short list comes back whole and nothing is invented", () => {
    expect(shuffleTop([1, 2], 9)).toEqual([1, 2]);
    expect(shuffleTop([], 9)).toEqual([]);
    expect(shuffleTop([1, 2, 3, 4, 5], 9, 15)).toHaveLength(5);
  });

  test("the list it was given is left as it was", () => {
    const copy = [...items];
    shuffleTop(items, 9, 15);
    expect(items).toEqual(copy);
  });
});
