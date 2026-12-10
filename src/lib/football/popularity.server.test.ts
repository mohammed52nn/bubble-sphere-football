import { describe, expect, test } from "bun:test";
import type { Pageviews } from "./pageviews";
import { viewsByQid, type AttentionLoaders } from "./popularity.server";

const reads = (total: number): Pageviews => ({ total, days: 60, series: [total] });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Two players whose English article titles use underscores on one side and spaces on the other, as in real life. */
const loaders = (over: Partial<AttentionLoaders> = {}): AttentionLoaders => ({
  titles: async () =>
    new Map([
      ["Q1", "Mohamed Salah"],
      ["Q2", "Erling_Haaland"],
    ]),
  views: async () =>
    new Map([
      ["Mohamed Salah", reads(500)],
      ["Erling Haaland", reads(900)],
    ]),
  ...over,
});

describe("viewsByQid", () => {
  test("gives the reads of each item through its English article", async () => {
    const result = await viewsByQid(["Q1", "Q2"], loaders());
    expect([...(result ?? [])]).toEqual([
      ["Q1", 500],
      ["Q2", 900],
    ]);
  });

  test("asks for the ids it was given, then for exactly the articles it found", async () => {
    const asked: unknown[] = [];
    await viewsByQid(
      ["Q1", "Q2"],
      loaders({
        titles: async (ids) => {
          asked.push(["titles", [...ids]]);
          return new Map([["Q1", "Mohamed Salah"]]);
        },
        views: async (titles) => {
          asked.push(["views", [...titles]]);
          return new Map();
        },
      }),
    );
    expect(asked).toEqual([
      ["titles", ["Q1", "Q2"]],
      ["views", ["Mohamed Salah"]],
    ]);
  });

  test("an item whose article has no numbers is left out, the others stay", async () => {
    const result = await viewsByQid(
      ["Q1", "Q2"],
      loaders({ views: async () => new Map([["Mohamed Salah", reads(500)]]) }),
    );
    expect([...(result ?? [])]).toEqual([["Q1", 500]]);
  });

  test("no English article for anyone gives null", async () => {
    expect(await viewsByQid(["Q1"], loaders({ titles: async () => new Map() }))).toBeNull();
  });

  test("a failing request gives null and never throws", async () => {
    const boom = async () => {
      throw new Error("wikipedia down");
    };
    expect(await viewsByQid(["Q1"], loaders({ titles: boom }))).toBeNull();
    expect(await viewsByQid(["Q1"], loaders({ views: boom }))).toBeNull();
  });

  test("a slow answer is not waited for beyond the time given", async () => {
    const started = performance.now();
    const result = await viewsByQid(
      ["Q1"],
      loaders({
        views: async () => {
          await sleep(400);
          return new Map([["Mohamed Salah", reads(500)]]);
        },
      }),
      40,
    );
    expect(result).toBeNull();
    expect(performance.now() - started).toBeLessThan(300);
  });

  test("a request that fails after the time is up does not crash anything", async () => {
    const result = await viewsByQid(
      ["Q1"],
      loaders({
        views: async () => {
          await sleep(60);
          throw new Error("too late and broken");
        },
      }),
      15,
    );
    expect(result).toBeNull();
    await sleep(120); // the broken request settles now; an unhandled rejection would fail the run
  });
});
