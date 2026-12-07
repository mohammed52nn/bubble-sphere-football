import { afterEach, expect, test } from "bun:test";
import { cacheDrop, cacheGet } from "./cache.server";
import { searchPlayers } from "./name-search.server";
import type { EngineResult } from "./search-engine.server";

afterEach(() => cacheDrop(""));

const found: EngineResult = {
  hits: [{ latinName: "Test Player", displayName: "لاعب تجريبي", club: null }],
  interpretation: "لاعب تجريبي",
};

test("freeOnly never calls the AI, even when the free search finds nothing", async () => {
  let aiCalls = 0;
  const result = await searchPlayers(
    "Zzxqv Nonexistent",
    {
      free: async () => null,
      ai: async () => {
        aiCalls += 1;
        return found;
      },
    },
    true,
  );
  expect(result).toBeNull();
  expect(aiCalls).toBe(0);
});

test("freeOnly returns the free answer when there is one", async () => {
  const result = await searchPlayers(
    "Mohamed Salah",
    { free: async () => found, ai: async () => null },
    true,
  );
  expect(result?.hits[0]?.latinName).toBe("Test Player");
});

test("freeOnly treats a failing free search as 'nothing found', not as an error", async () => {
  const result = await searchPlayers(
    "Whoever",
    {
      free: async () => {
        throw new Error("wikidata_503");
      },
      ai: async () => found,
    },
    true,
  );
  expect(result).toBeNull();
});

test("freeOnly leaves no mark in the AI cache, so the main search still gets its AI answer", async () => {
  let aiCalls = 0;
  const deps = {
    free: async () => null,
    ai: async () => {
      aiCalls += 1;
      return found;
    },
  };
  await searchPlayers("Mmnnbb Fresh Text", deps, true);
  expect(cacheGet("ai-search:mmnnbb fresh text")).toBeNull();
  const main = await searchPlayers("Mmnnbb Fresh Text", deps, false);
  expect(main?.hits[0]?.latinName).toBe("Test Player");
  expect(aiCalls).toBe(1);
});

test("the normal search is unchanged: nothing found for free falls back to the AI", async () => {
  let aiCalls = 0;
  const result = await searchPlayers(
    "Qqwwee Unknownish",
    {
      free: async () => null,
      ai: async () => {
        aiCalls += 1;
        return found;
      },
    },
    false,
  );
  expect(result?.hits.length).toBe(1);
  expect(aiCalls).toBe(1);
});
