import { describe, expect, test } from "bun:test";
import { articleKey, parseEnwikiTitles, parsePageviews, rankByViews } from "./pageviews";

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

// ---- English article titles, read from Wikidata's `wbgetentities&props=sitelinks&sitefilter=enwiki`

const titlesAnswer = {
  entities: {
    Q1: {
      type: "item",
      id: "Q1",
      sitelinks: { enwiki: { site: "enwiki", title: "Mohamed Salah", badges: [] } },
    },
    // The API sends an empty LIST when an item has no sitelink at all.
    Q2: { type: "item", id: "Q2", sitelinks: [] },
    Q3: { type: "item", id: "Q3", sitelinks: { arwiki: { site: "arwiki", title: "محمد صلاح" } } },
    Q4: { type: "item", id: "Q4", sitelinks: { enwiki: { site: "enwiki", title: "   " } } },
    nonsense: { sitelinks: { enwiki: { title: "Not an item" } } },
  },
};

test("the English article of each item is read; items without one are left out", () => {
  expect([...parseEnwikiTitles(titlesAnswer)]).toEqual([["Q1", "Mohamed Salah"]]);
});

test("bad input to the title reader gives an empty map", () => {
  for (const bad of [
    null,
    undefined,
    5,
    "x",
    [],
    {},
    { entities: null },
    { entities: [] },
    { entities: { Q1: null } },
  ]) {
    expect(parseEnwikiTitles(bad).size).toBe(0);
  }
});

// ---- ordering a list by what people look up

const hit = (name: string, qid?: string) => ({ name, qid });
const names = (list: { name: string }[] | null) => list?.map((item) => item.name);

describe("ordering a list by reads", () => {
  test("the most-read player comes first, even if another has more languages", () => {
    const list = [hit("veteran", "Q1"), hit("young star", "Q2"), hit("quiet", "Q3")];
    const views = new Map([
      ["Q1", 300],
      ["Q2", 9000],
      ["Q3", 20],
    ]);
    expect(names(rankByViews(list, views))).toEqual(["young star", "veteran", "quiet"]);
  });

  test("players with no number keep their old order after the others", () => {
    const list = [hit("a", "Q1"), hit("b", "Q2"), hit("c", "Q3"), hit("d")];
    const views = new Map([
      ["Q1", 10],
      ["Q3", 50],
    ]);
    expect(names(rankByViews(list, views))).toEqual(["c", "a", "b", "d"]);
  });

  test("equal reads keep the order they came in", () => {
    const list = [hit("a", "Q1"), hit("b", "Q2"), hit("c", "Q3")];
    const views = new Map([
      ["Q1", 100],
      ["Q2", 100],
      ["Q3", 100],
    ]);
    expect(names(rankByViews(list, views))).toEqual(["a", "b", "c"]);
  });

  test("numbers that cover under half of the list are not trusted", () => {
    const list = [hit("a", "Q1"), hit("b", "Q2"), hit("c", "Q3"), hit("d", "Q4")];
    expect(rankByViews(list, new Map([["Q1", 10]]))).toBeNull();
    expect(
      names(
        rankByViews(
          list,
          new Map([
            ["Q1", 10],
            ["Q2", 5],
          ]),
        ),
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  test("no numbers, or an empty list, gives null so the caller keeps its own order", () => {
    expect(rankByViews([hit("a", "Q1")], null)).toBeNull();
    expect(rankByViews([], new Map([["Q1", 1]]))).toBeNull();
  });

  test("the list it was given is left as it was", () => {
    const list = [hit("a", "Q1"), hit("b", "Q2")];
    rankByViews(
      list,
      new Map([
        ["Q2", 9],
        ["Q1", 1],
      ]),
    );
    expect(names(list)).toEqual(["a", "b"]);
  });
});
