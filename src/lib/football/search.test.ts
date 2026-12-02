/// <reference types="bun" />
import { afterEach, expect, mock, test } from "bun:test";
import { cacheDrop } from "./cache.server";
import { classifyQuery, cleanLabel, foldName, pickPrimary, rosterMatches, shuffled, spellingVariants } from "./query-classify";
import { ROSTER } from "./roster";

// ---- understanding queries (pure) -------------------------------------------------------------

test("position words are understood and removed from the name", () => {
  const a = classifyQuery("مهاجمين الدوري الانجليزي");
  expect(a.kind).toBe("league");
  expect(a.kind === "league" && a.position?.id).toBe("forward");

  const b = classifyQuery("حراس مصر");
  expect(b.kind === "nation" && b.position?.id).toBe("goalkeeper");

  const c = classifyQuery("مدافعين ريال مدريد");
  expect(c.kind === "entity" && c.text).toBe("ريال مدريد");
  expect(c.kind === "entity" && c.position?.id).toBe("defender");

  const d = classifyQuery("best strikers premier league");
  expect(d.kind === "league" && d.position?.id).toBe("forward");
});

test("descriptive words around a name are dropped, the name itself is untouched", () => {
  const q = classifyQuery("افضل لاعبي برشلونة");
  expect(q.kind === "entity" && q.text).toBe("برشلونة"); // original spelling kept (no ة → ه)
  const n = classifyQuery("Mohamed Salah");
  expect(n.kind === "entity" && n.text).toBe("Mohamed Salah");
});

test("Arabic filler words no longer hide a nationality or league", () => {
  expect(classifyQuery("نجوم من فرنسا").kind).toBe("nation");
  expect(classifyQuery("افضل لاعبي مصر").kind).toBe("nation");
  expect(classifyQuery("المصريين").kind).toBe("nation");
  expect(classifyQuery("دوري مصر").kind).toBe("league");
  expect(classifyQuery("الدوري السعودي").kind).toBe("league");
});

test("a lone position word is a general position search", () => {
  expect(classifyQuery("مهاجمين").kind).toBe("position");
  expect(classifyQuery("top goalkeepers").kind).toBe("position");
});

test("roster matching ignores accents, hamza and word order", () => {
  const names = (q: string) => rosterMatches(ROSTER, q).map((p) => p.latinName);
  expect(names("mbappe")).toContain("Kylian Mbappé");
  expect(names("salah mohamed")).toEqual(["Mohamed Salah"]);
  expect(names("ارلينغ")).toContain("Erling Haaland");
  expect(names("")).toEqual([]);
  expect(foldName("Kylian Mbappé")).toBe("kylian mbappe");
});

test("shuffle keeps every item and does not change the input", () => {
  const input = [1, 2, 3, 4, 5, 6];
  const out = shuffled(input);
  expect([...out].sort()).toEqual(input);
  expect(input).toEqual([1, 2, 3, 4, 5, 6]);
});

// ---- the engine, with Wikidata/Wikipedia answered by a fake --------------------------------------

type Row = Record<string, string>;
const wd = (qid: string) => `http://www.wikidata.org/entity/${qid}`;
let sparqlLog: string[] = [];
let handler: (url: string, decoded: string) => unknown = () => ({});

mock.module("./wiki-fetch.server", () => ({
  wikiFetch: async (url: string) => {
    const decoded = decodeURIComponent(url);
    if (decoded.includes("query.wikidata.org")) sparqlLog.push(decoded);
    return new Response(JSON.stringify(handler(url, decoded)), { status: 200 });
  },
}));
const { engineSearch } = await import("./search-engine.server");

const bindings = (rows: Row[]) => ({
  results: { bindings: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { value: v }]))) },
});

afterEach(() => {
  cacheDrop("");
  sparqlLog = [];
});

test("league + position: the position filter is sent and the answer says so", async () => {
  handler = (_url, decoded) =>
    decoded.includes("query.wikidata.org")
      ? bindings([{ p: wd("Q1"), en: "Erling Haaland", ar: "إرلينغ هالاند", teamL: "مانشستر سيتي" }])
      : {};
  const result = await engineSearch("مهاجمين الدوري الانجليزي");
  expect(sparqlLog[0]).toContain("forward|striker|winger");
  expect(result?.hits[0]?.latinName).toBe("Erling Haaland");
  expect(result?.interpretation).toContain("المهاجمين");
});

test("when the position filter finds nothing, the unfiltered answer is shown honestly", async () => {
  handler = (_url, decoded) =>
    decoded.includes("query.wikidata.org")
      ? bindings(decoded.includes("P413") ? [] : [{ p: wd("Q2"), en: "Kevin De Bruyne", ar: "كيفن دي بروين", teamL: "نابولي" }])
      : {};
  const result = await engineSearch("حراس الدوري الايطالي");
  expect(result?.hits.map((h) => h.latinName)).toEqual(["Kevin De Bruyne"]);
  expect(result?.interpretation).toContain("لم نجد");
});

test("a common name shows the other notable footballers who share it", async () => {
  handler = (url, decoded) => {
    if (decoded.includes("wbsearchentities")) return { search: [{ id: "Q10" }, { id: "Q11" }, { id: "Q12" }] };
    if (decoded.includes("VALUES")) {
      return bindings([
        { p: wd("Q10"), en: "Cristiano Ronaldo", ar: "كريستيانو رونالدو", kind: "player", links: "300" },
        { p: wd("Q11"), en: "Ronaldo", ar: "رونالدو", kind: "player", links: "150" },
        { p: wd("Q12"), en: "Obscure Ronaldo", ar: "", kind: "player", links: "3" },
      ]);
    }
    return bindings([]);
  };
  const result = await engineSearch("رونالدو");
  const names = result?.hits.map((h) => h.latinName);
  expect(names).toContain("Cristiano Ronaldo");
  expect(names).toContain("Ronaldo");
  expect(names).not.toContain("Obscure Ronaldo"); // too obscure to show
  expect(result?.interpretation).toContain("المطابقين");
});

test("a misspelt name is retried with Wikipedia's suggestion", async () => {
  handler = (url, decoded) => {
    if (decoded.includes("wikipedia.org") && decoded.includes("srinfo=suggestion")) {
      return { query: { searchinfo: { suggestion: "Mbappé" } } };
    }
    if (decoded.includes("wbsearchentities")) return { search: decoded.includes("search=Mbappé") ? [{ id: "Q20" }] : [] };
    if (decoded.includes("VALUES")) return bindings([{ p: wd("Q20"), en: "Kylian Mbappé", ar: "كيليان مبابي", kind: "player", links: "200" }]);
    return bindings([]);
  };
  const result = await engineSearch("Mbape");
  expect(result?.hits[0]?.latinName).toBe("Kylian Mbappé");
  expect(result?.interpretation).toContain("صحّحنا");
});

test("a lone position works without any network (built-in pack)", async () => {
  handler = () => {
    throw new Error("network must not be used");
  };
  const result = await engineSearch("مهاجمين");
  expect(result?.hits.length).toBeGreaterThan(0);
  expect(result?.interpretation).toContain("المهاجمين");
});

test("when open data fails, the last good answer is still shown", async () => {
  handler = (_url, decoded) =>
    decoded.includes("query.wikidata.org") ? bindings([{ p: wd("Q1"), en: "Erling Haaland", ar: "إرلينغ هالاند" }]) : {};
  const first = await engineSearch("مهاجمين الدوري الالماني");
  expect(first?.hits.length).toBe(1);
  cacheDrop("engine:"); // the 6-hour answer expired, the 7-day fallback did not
  handler = () => {
    throw new Error("rate limited");
  };
  const second = await engineSearch("مهاجمين الدوري الالماني");
  expect(second?.hits[0]?.latinName).toBe("Erling Haaland");
});

// ---- same name, different people ------------------------------------------------------------

test("disambiguation brackets are dropped from labels", () => {
  expect(cleanLabel("بيليه (لاعب كرة قدم)")).toBe("بيليه");
  expect(cleanLabel("Pelé (footballer, born 1991)")).toBe("Pelé");
  expect(cleanLabel("Lionel Messi")).toBe("Lionel Messi");
});

test("the most notable namesake wins, clubs keep search order", () => {
  const legend = { kind: "player", links: 150, id: "legend" };
  const young = { kind: "player", links: 12, id: "young" };
  expect(pickPrimary([young, legend])?.id).toBe("legend");
  const club = { kind: "club", links: 5, id: "club" };
  expect(pickPrimary([club, legend])?.id).toBe("club");
  expect(pickPrimary([])).toBeUndefined();
});

test("spelling variants cover the usual slips", () => {
  expect(spellingVariants("فاطمه")).toContain("فاطمة");
  expect(spellingVariants("أحمد")).toContain("احمد");
  expect(spellingVariants("Mbappé")).toContain("Mbappe");
  expect(spellingVariants("Ronaldoo")).toContain("Ronaldo");
  expect(spellingVariants("Messi")).not.toContain("Messi");
});

// ---- home screen mix --------------------------------------------------------------------------

import { HOME_POOL, HOME_SIZE, pickHome } from "./home-pool";

test("home screen: 11 bubbles = 9 players + 1 goalkeeper + 1 coach, no repeats", () => {
  for (let i = 0; i < 50; i++) {
    const picks = pickHome();
    expect(picks.length).toBe(HOME_SIZE);
    expect(HOME_SIZE).toBe(11);
    expect(picks.filter((p) => p.role === "player").length).toBe(9);
    expect(picks.filter((p) => p.role === "keeper").length).toBe(1);
    expect(picks.filter((p) => p.role === "coach").length).toBe(1);
    expect(new Set(picks.map((p) => p.latinName)).size).toBe(11);
  }
});

test("home screen pools mix legends and today's players, and are random", () => {
  expect(HOME_POOL.player.some((p) => p.latinName === "Pelé")).toBe(true);
  expect(HOME_POOL.player.some((p) => p.latinName === "Mohamed Salah")).toBe(true);
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) seen.add(pickHome().map((p) => p.latinName).join("|"));
  expect(seen.size).toBeGreaterThan(30);
  const skipped = pickHome(new Set(["Pep Guardiola"]));
  expect(skipped.some((p) => p.latinName === "Pep Guardiola")).toBe(false);
});
