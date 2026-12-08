import { expect, test } from "bun:test";
import { articleKey, parsePageviews } from "./pageviews";

/** The shape of `action=query&prop=pageviews&formatversion=2`: a list of pages, each with a day → reads object. */
const answer = (pageviews: Record<string, number | null>, title = "Mohamed Salah") => ({
  batchcomplete: true,
  query: { pages: [{ pageid: 1, ns: 0, title, pageviews }] },
});

test("titles with underscores and spaces are the same article", () => {
  expect(articleKey("Lionel_Messi")).toBe("Lionel Messi");
  expect(articleKey("  Lionel Messi ")).toBe("Lionel Messi");
});

test("reads are summed per article and the series is sorted oldest first", () => {
  const parsed = parsePageviews(
    answer({ "2026-11-03": 30, "2026-11-01": 10, "2026-11-02": 20 }),
  ).get("Mohamed Salah");
  expect(parsed).toEqual({ total: 60, days: 3, series: [10, 20, 30] });
});

test("days that are not published yet (null) at the ends are dropped, inner gaps count as zero", () => {
  const parsed = parsePageviews(
    answer({
      "2026-11-01": null, // the article did not exist yet
      "2026-11-02": 5,
      "2026-11-03": null, // a gap inside the period
      "2026-11-04": 7,
      "2026-11-05": null, // today's number is not published yet
    }),
  ).get("Mohamed Salah");
  expect(parsed).toEqual({ total: 12, days: 3, series: [5, 0, 7] });
});

test("the older object-by-page-id format is understood too", () => {
  const legacy = {
    query: {
      pages: { "123": { pageid: 123, title: "Lionel_Messi", pageviews: { "2026-11-01": 100 } } },
    },
  };
  expect(parsePageviews(legacy).get("Lionel Messi")?.total).toBe(100);
});

test("several articles in one answer, and an article without data is simply absent", () => {
  const parsed = parsePageviews({
    query: {
      pages: [
        { title: "A", pageviews: { "2026-11-01": 4 } },
        { title: "B", pageviews: { "2026-11-01": null } },
        { title: "C" },
        { title: "D", pageviews: null },
        { missing: true, title: "E" },
      ],
    },
  });
  expect([...parsed.keys()]).toEqual(["A"]);
});

test("nonsense in, nothing out: no throw on any shape the service could send", () => {
  for (const bad of [null, undefined, 5, "x", [], {}, { query: null }, { query: { pages: 7 } }]) {
    expect(parsePageviews(bad).size).toBe(0);
  }
  // negative or non-numeric reads and keys that are not dates are ignored
  const parsed = parsePageviews(
    answer({ "2026-11-01": -4, "not-a-date": 9, "2026-11-02": 6 } as Record<string, number | null>),
  );
  expect(parsed.get("Mohamed Salah")).toEqual({ total: 6, days: 1, series: [6] });
});
