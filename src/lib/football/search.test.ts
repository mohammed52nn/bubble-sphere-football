import { afterEach, expect, mock, test } from "bun:test";
import { cacheDrop } from "./cache.server";
import { classifyQuery, cleanLabel, foldName, pickPrimary, plainTerms, rosterMatches, shuffled, spellingVariants } from "./query-classify";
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

// ---- league and nation lists: the players people look up now come first -------------------------

/** Listed the way Wikidata gives them (most languages first): the veterans lead, the two rising players are far behind. */
const listed = ["Veteran A", "Veteran B", "Veteran C", "Rising D", "Rising E", "Quiet F"];
const reads: Record<string, number> = { "Veteran A": 100, "Veteran B": 200, "Veteran C": 300, "Rising D": 9000, "Rising E": 7000, "Quiet F": 50 };
const listRows = () => bindings(listed.map((en, i) => ({ p: wd(`Q${100 + i}`), en, ar: "", teamL: "نادٍ", links: String(90 - i * 10) })));
const enwikiAnswer = () => ({
  entities: Object.fromEntries(listed.map((en, i) => [`Q${100 + i}`, { sitelinks: { enwiki: { site: "enwiki", title: en } } }])),
});
const readsAnswer = (only: string[] = listed) => ({
  query: { pages: only.map((en, i) => ({ pageid: i + 1, title: en, pageviews: { "2026-12-01": reads[en] ?? 0, "2026-12-02": 0 } })) },
});
const listWeb = (extra: (decoded: string) => unknown) => {
  handler = (_url, decoded) => (decoded.includes("query.wikidata.org") ? listRows() : extra(decoded));
};
const wikipediaFor = (only?: string[]) => (decoded: string) => {
  if (decoded.includes("wbgetentities") && decoded.includes("sitefilter=enwiki")) return enwikiAnswer();
  if (decoded.includes("prop=pageviews")) return readsAnswer(only);
  return {};
};
const firstThree = (result: Awaited<ReturnType<typeof engineSearch>>) => result?.hits.slice(0, 3).map((h) => h.latinName);

test("a league's list puts the players people look up now on top, not only those with the most languages", async () => {
  listWeb(wikipediaFor());
  const result = await engineSearch("الدوري السعودي");
  expect(firstThree(result)).toEqual(["Rising D", "Rising E", "Veteran C"]);
  expect([...(result?.hits.map((h) => h.latinName) ?? [])].sort()).toEqual([...listed].sort()); // nobody is lost on the way
});

test("a nation's list is ordered the same way", async () => {
  listWeb(wikipediaFor());
  expect(firstThree(await engineSearch("افضل لاعبي مصر"))).toEqual(["Rising D", "Rising E", "Veteran C"]);
});

test("when Wikipedia cannot be reached, the list keeps the order it came in", async () => {
  listWeb(() => {
    throw new Error("wikipedia down");
  });
  expect(firstThree(await engineSearch("الدوري السعودي"))).toEqual(["Veteran A", "Veteran B", "Veteran C"]);
});

test("reads that cover under half of the list are not trusted", async () => {
  listWeb(wikipediaFor(["Rising D"]));
  expect(firstThree(await engineSearch("الدوري السعودي"))).toEqual(["Veteran A", "Veteran B", "Veteran C"]);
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

// ---- smarter name search: three free searches compared, reads break ties -----------------------------

/** What `action=query&prop=pageviews` answers: the same number of reads on each of the last 60 days. */
const pageviewsAnswer = (perDay: Record<string, number>) => ({
  query: {
    pages: Object.entries(perDay).map(([title, reads], index) => ({
      pageid: index + 1,
      ns: 0,
      title,
      pageviews: Object.fromEntries(
        Array.from({ length: 60 }, (_, d) => [
          new Date(Date.UTC(2026, 9, 9 + d)).toISOString().slice(0, 10),
          reads,
        ]),
      ),
    })),
  },
});

const cristianoRow = {
  p: wd("Q11571"),
  en: "Cristiano Ronaldo",
  ar: "كريستيانو رونالدو",
  kind: "player",
  links: "270",
  club: wd("Q80"),
  clubAr: "النصر",
  clubEn: "Al Nassr FC",
  since: "2023-01-01T00:00:00Z",
  dob: "1985-02-05T00:00:00Z",
  enT: "Cristiano Ronaldo",
};
const nazarioRow = {
  p: wd("Q529207"),
  en: "Ronaldo",
  ar: "رونالدو",
  kind: "player",
  links: "120",
  dob: "1976-09-18T00:00:00Z",
  enT: "Ronaldo (Brazilian footballer)",
};

test("a full-text search finds the famous player whose name does not START with the typed word", async () => {
  const urls: string[] = [];
  handler = (_url, decoded) => {
    urls.push(decoded);
    if (decoded.includes("wbsearchentities"))
      return { search: [{ id: "Q529207", match: { type: "label", text: "Ronaldo" } }] };
    if (decoded.includes("list=search"))
      return { query: { search: [{ title: "Q11571" }, { title: "Q529207" }] } };
    if (decoded.includes("prop=pageviews"))
      return pageviewsAnswer({
        "Cristiano Ronaldo": 80_000,
        "Ronaldo (Brazilian footballer)": 9_000,
      });
    if (decoded.includes("VALUES")) return bindings([nazarioRow, cristianoRow]);
    return bindings([]);
  };
  const result = await engineSearch("Ronaldo");
  // the label search alone would have answered with the retired namesake first
  expect(result?.hits.slice(0, 2).map((h) => h.latinName)).toEqual([
    "Cristiano Ronaldo",
    "Ronaldo",
  ]);
  expect(result?.interpretation).toContain("الأرجح أنك تقصد «كريستيانو رونالدو»");
  expect(
    urls.some((u) => u.includes("list=search") && u.includes("haswbstatement:P106=Q937857")),
  ).toBe(true);
});

test("Wikipedia reads decide between two namesakes who are equally well-known", async () => {
  const requests: string[] = [];
  handler = (_url, decoded) => {
    if (decoded.includes("wbsearchentities")) return { search: [{ id: "Q20" }, { id: "Q21" }] };
    if (decoded.includes("prop=pageviews")) {
      requests.push(decoded);
      return pageviewsAnswer({ "David Silva": 300, "Bernardo Silva": 9_000 });
    }
    if (decoded.includes("VALUES")) {
      return bindings([
        { p: wd("Q20"), en: "David Silva", kind: "player", links: "90", enT: "David Silva" },
        { p: wd("Q21"), en: "Bernardo Silva", kind: "player", links: "90", enT: "Bernardo Silva" },
      ]);
    }
    return bindings([]);
  };
  const result = await engineSearch("Silva");
  expect(result?.hits[0]?.latinName).toBe("Bernardo Silva");
  expect(requests.length).toBe(1); // one request for all candidates, titles joined
  expect(requests[0]).toContain("David Silva|Bernardo Silva");
});

test("no reads are requested when one candidate clearly wins", async () => {
  let reads = 0;
  handler = (_url, decoded) => {
    if (decoded.includes("wbsearchentities")) return { search: [{ id: "Q1" }] };
    if (decoded.includes("prop=pageviews")) {
      reads++;
      return pageviewsAnswer({});
    }
    if (decoded.includes("VALUES"))
      return bindings([
        { p: wd("Q1"), en: "Mohamed Salah", ar: "محمد صلاح", kind: "player", links: "150" },
      ]);
    return bindings([]);
  };
  const result = await engineSearch("Mohamed Salah");
  expect(result?.hits[0]?.latinName).toBe("Mohamed Salah");
  expect(reads).toBe(0);
});

test("a club word next to a name is context: Wikipedia's search finds him and the club confirms it", async () => {
  const urls: string[] = [];
  handler = (_url, decoded) => {
    urls.push(decoded);
    if (decoded.includes("wbsearchentities")) return { search: [] };
    if (decoded.includes("generator=search")) {
      return {
        query: {
          pages: [
            { pageid: 7, title: "Mohamed Salah", index: 1, pageprops: { wikibase_item: "Q1" } },
          ],
        },
      };
    }
    if (decoded.includes("list=search")) return { query: { search: [] } };
    if (decoded.includes("VALUES")) {
      return bindings([
        {
          p: wd("Q1"),
          en: "Mohamed Salah",
          ar: "محمد صلاح",
          kind: "player",
          links: "150",
          club: wd("Q1130849"),
          clubAr: "ليفربول",
          clubEn: "Liverpool F.C.",
          since: "2017-07-01T00:00:00Z",
          dob: "1992-06-15T00:00:00Z",
        },
      ]);
    }
    return bindings([]);
  };
  const result = await engineSearch("Salah Liverpool");
  expect(result?.hits[0]?.latinName).toBe("Mohamed Salah");
  expect(
    urls.some(
      (u) => u.includes("generator=search") && u.includes("gsrsearch=Salah Liverpool footballer"),
    ),
  ).toBe(true);
});

test("Arabic names go to the Arabic Wikipedia with an Arabic football term", async () => {
  const urls: string[] = [];
  handler = (_url, decoded) => {
    urls.push(decoded);
    if (decoded.includes("generator=search")) {
      return {
        query: {
          pages: [{ pageid: 3, title: "محمد صلاح", index: 1, pageprops: { wikibase_item: "Q1" } }],
        },
      };
    }
    if (decoded.includes("VALUES")) {
      return bindings([
        {
          p: wd("Q1"),
          en: "Mohamed Salah",
          ar: "محمد صلاح",
          kind: "player",
          links: "150",
          clubAr: "ليفربول",
          club: wd("Q9"),
        },
      ]);
    }
    return decoded.includes("wbsearchentities") ? { search: [] } : bindings([]);
  };
  const result = await engineSearch("صلاح ليفربول");
  expect(result?.hits[0]?.latinName).toBe("Mohamed Salah");
  expect(urls.some((u) => u.includes("https://ar.wikipedia.org/") && u.includes('"كرة قدم"'))).toBe(
    true,
  );
});

test("when the extra searches and the reads fail, the label search still answers as before", async () => {
  handler = (_url, decoded) => {
    if (decoded.includes("wbsearchentities"))
      return { search: [{ id: "Q529207" }, { id: "Q11571" }] };
    if (decoded.includes("VALUES")) return bindings([cristianoRow, nazarioRow]);
    if (
      decoded.includes("list=search") ||
      decoded.includes("prop=pageviews") ||
      decoded.includes("generator=search")
    ) {
      throw new Error("service busy");
    }
    return bindings([]);
  };
  const result = await engineSearch("Ronaldo");
  expect(result?.hits.map((h) => h.latinName)).toContain("Cristiano Ronaldo");
  expect(result?.hits.map((h) => h.latinName)).toContain("Ronaldo");
});

test('a total outage is not remembered as "nothing found": the next search can still succeed', async () => {
  handler = () => {
    throw new Error("rate limited");
  };
  expect(await engineSearch("Haaland")).toBeNull();
  handler = (_url, decoded) => {
    if (decoded.includes("wbsearchentities")) return { search: [{ id: "Q5" }] };
    if (decoded.includes("VALUES"))
      return bindings([
        { p: wd("Q5"), en: "Erling Haaland", ar: "إرلينغ هالاند", kind: "player", links: "140" },
      ]);
    return bindings([]);
  };
  expect((await engineSearch("Haaland"))?.hits[0]?.latinName).toBe("Erling Haaland");
});

test("home-screen names use the label search only (no extra requests)", async () => {
  const seen: string[] = [];
  handler = (_url, decoded) => {
    seen.push(decoded);
    if (decoded.includes("wbsearchentities")) return { search: [{ id: "Q1" }] };
    if (decoded.includes("VALUES"))
      return bindings([
        {
          p: wd("Q1"),
          en: "Pelé",
          ar: "بيليه",
          kind: "player",
          links: "200",
          enT: "Pelé",
          arT: "بيليه",
        },
      ]);
    return bindings([]);
  };
  const { resolveHomePerson } = await import("./search-engine.server");
  const identity = await resolveHomePerson("Pelé", "player");
  expect(identity?.qid).toBe("Q1");
  expect(
    seen.some(
      (u) =>
        u.includes("list=search") || u.includes("generator=search") || u.includes("prop=pageviews"),
    ),
  ).toBe(false);
});

test("the cap on candidates never cuts the first result of any search", async () => {
  const labelIds = Array.from({ length: 10 }, (_, i) => `Q${200 + i}`);
  let asked: string[] = [];
  handler = (_url, decoded) => {
    if (decoded.includes("wbsearchentities")) return { search: labelIds.map((id) => ({ id })) };
    if (decoded.includes("list=search")) {
      return {
        query: {
          search: ["Q11571", "Q300", "Q301", "Q302", "Q303", "Q304", "Q305", "Q306"].map(
            (title) => ({ title }),
          ),
        },
      };
    }
    if (decoded.includes("VALUES")) {
      const values = /VALUES \?p \{([^}]*)\}/.exec(decoded)?.[1] ?? "";
      asked = values.match(/wd:Q\d+/g)?.map((id) => id.slice(3)) ?? [];
      return bindings(
        asked.map((id) => ({ p: wd(id), en: `Player ${id}`, kind: "player", links: "20" })),
      );
    }
    return bindings([]);
  };
  await engineSearch("Player");
  expect(asked.length).toBeLessThanOrEqual(14);
  expect(asked).toContain("Q11571"); // first of the full-text search, though the label search filled ten places
  expect(asked).toContain("Q200"); // and so is the first of the label search
  expect(asked).not.toContain("Q209"); // only the tail of the longer list is cut, evenly from both
});

test("search operators typed by a person never reach the full-text searches", async () => {
  expect(plainTerms('Salah insource:"x" -Liverpool ~ (a) *')).toBe("Salah insource x Liverpool a");
  expect(plainTerms("N'Golo Kanté")).toBe("N'Golo Kanté");
  expect(plainTerms("مُحَمَّد صلاح")).toBe("مُحَمَّد صلاح");
  expect(plainTerms("!!!")).toBe("");
  expect(plainTerms("x".repeat(200)).length).toBe(80);

  const urls: string[] = [];
  handler = (_url, decoded) => {
    urls.push(decoded);
    if (decoded.includes("wbsearchentities")) return { search: [] };
    return bindings([]);
  };
  await engineSearch('Salah haswbstatement:P31=Q5 insource:"x" liverpool');
  const full = urls.find((u) => u.includes("list=search") && u.includes("haswbstatement:P106"));
  expect(full).toBeDefined();
  // only OUR keyword has a colon; the typed one lost its colon and the quotes
  expect(full?.match(/haswbstatement:/g)?.length).toBe(1);
  expect(full).not.toContain("insource:");
  expect(full).not.toContain('"x"');
});
