import { describe, expect, test } from "bun:test";
import { FIND_HABITS, FIND_TIPS } from "./find-tips";
import { classifyQuery } from "./query-classify";

describe("how to find players: the examples really work", () => {
  for (const tip of FIND_TIPS) {
    test(`"${tip.example}" is read as ${tip.kind}${tip.position ? ` with ${tip.position}` : ""}`, () => {
      const read = classifyQuery(tip.example);
      expect(read.kind).toBe(tip.kind);
      // Every kind of reading carries its position (or null): a league or nation example with a
      // position must really have it, and one without must not have it by accident.
      expect(read.position?.id ?? null).toBe(tip.position ?? null);
    });
  }

  test("no two tips share an id or an example", () => {
    expect(new Set(FIND_TIPS.map((tip) => tip.id)).size).toBe(FIND_TIPS.length);
    expect(new Set(FIND_TIPS.map((tip) => tip.example)).size).toBe(FIND_TIPS.length);
  });

  test("every tip has its words and a clean example", () => {
    for (const tip of FIND_TIPS) {
      expect(tip.way.trim()).not.toBe("");
      expect(tip.text.trim()).not.toBe("");
      expect(tip.example).toBe(tip.example.trim());
      expect(tip.example.length).toBeGreaterThan(1);
    }
  });

  test("the plain habits are real sentences", () => {
    expect(FIND_HABITS.length).toBeGreaterThanOrEqual(3);
    for (const line of FIND_HABITS) expect(line.trim().endsWith(".")).toBe(true);
  });
});
