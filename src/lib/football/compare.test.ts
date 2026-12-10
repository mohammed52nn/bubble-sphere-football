import { describe, expect, test } from "bun:test";
import {
  buildCompareUrl,
  buildComparison,
  buildSuggestions,
  buildSummary,
  careerSpan,
  careerTotals,
  compareSeedsFromParams,
  formatMetric,
  isCoachSeed,
  isSamePlayer,
  latinSlug,
  parseCompareParams,
  positionGroup,
  seededRng,
  UPDATE_NOTICE,
} from "./compare";
import type { CareerStep, PlayerProfile, PlayerSeed } from "./types";

const step = (
  club: string,
  from: string,
  to: string | null,
  matches: number | null,
  goals: number | null,
): CareerStep => ({
  club,
  period: `${from.slice(0, 4)}–${to ? to.slice(0, 4) : ""}`,
  note: null,
  from,
  to,
  matches,
  goals,
});

const profile = (over: Partial<PlayerProfile> = {}): PlayerProfile => ({
  id: "p",
  fullName: null,
  displayName: "لاعب",
  latinName: "Player",
  nationality: "مصر",
  birthDate: "1992-06-15",
  age: 33,
  club: "نادي",
  position: "مهاجم",
  preferredFoot: "اليسرى",
  shirtNumber: null,
  height: "175 سم",
  marketValue: null,
  rating: null,
  bio: null,
  career: [step("أ", "2010-07-01", "2015-06-30", 100, 40), step("ب", "2015-07-01", null, 300, 150)],
  achievements: [],
  stats: [],
  image: null,
  imageSource: null,
  imageKind: "fallback",
  news: [],
  sources: [],
  confidence: 0.9,
  lastUpdated: "2026-12-05T00:00:00Z",
  nationalTeam: { name: "منتخب", matches: 100, goals: 60, period: "2011–" },
  status: "active",
  ...over,
});

const seed = (over: Partial<PlayerSeed> = {}): PlayerSeed => ({
  id: "s",
  displayName: "لاعب",
  latinName: "Player",
  club: null,
  nationality: null,
  position: null,
  fame: "known",
  reason: null,
  image: null,
  imageSource: null,
  imageKind: "fallback",
  hasNews: false,
  ...over,
});

const NOW = new Date("2026-12-05T00:00:00Z");

describe("position groups", () => {
  test("Arabic and English labels land in the right group", () => {
    expect(positionGroup("حارس مرمى")).toBe("keeper");
    expect(positionGroup("Goalkeeper")).toBe("keeper");
    expect(positionGroup("مهاجم / جناح أيمن")).toBe("attacker");
    expect(positionGroup("جناح أيسر")).toBe("attacker");
    expect(positionGroup("وسط هجومي")).toBe("midfielder");
    expect(positionGroup("لاعب وسط")).toBe("midfielder");
    expect(positionGroup("وسط دفاعي")).toBe("midfielder");
    expect(positionGroup("قلب دفاع")).toBe("defender");
    expect(positionGroup("ظهير أيمن")).toBe("defender");
    expect(positionGroup("مدرب")).toBe("unknown");
    expect(positionGroup(null)).toBe("unknown");
  });
});

describe("who is who", () => {
  test("different Wikidata items are never the same person, even with one name", () => {
    expect(
      isSamePlayer(
        { id: "a", qid: "Q1", latinName: "Ronaldo" },
        { id: "b", qid: "Q2", latinName: "Ronaldo" },
      ),
    ).toBe(false);
    expect(
      isSamePlayer({ id: "a", qid: "Q1", latinName: "X" }, { id: "b", qid: "Q1", latinName: "Y" }),
    ).toBe(true);
  });
  test("without ids the name decides, ignoring accents and case", () => {
    expect(
      isSamePlayer(
        { id: "a", latinName: "Kylian Mbappé" },
        { id: "b", qid: "Q9", latinName: "kylian  mbappe" },
      ),
    ).toBe(true);
  });
  test("coaches are recognised", () => {
    expect(isCoachSeed({ role: "coach", position: null })).toBe(true);
    expect(isCoachSeed({ position: "مدرب" })).toBe(true);
    expect(isCoachSeed({ role: "player", position: "مهاجم" })).toBe(false);
  });
  test("the slug matches the server's", () => {
    expect(latinSlug("Kylian Mbappé")).toBe("kylian-mbappe");
    expect(latinSlug("Son Heung-min")).toBe("son-heung-min");
  });
});

describe("career numbers", () => {
  test("totals need every club to carry the number", () => {
    expect(
      careerTotals([step("أ", "2010-00-00", null, 10, 1), step("ب", "2012-00-00", null, 20, 2)]),
    ).toEqual({ matches: 30, goals: 3 });
    expect(
      careerTotals([step("أ", "2010-00-00", null, 10, 1), step("ب", "2012-00-00", null, null, 2)]),
    ).toEqual({ matches: null, goals: 3 });
    expect(careerTotals([])).toEqual({ matches: null, goals: null });
  });
  test("span runs to today for an active player and to the last year for a retired one", () => {
    const career = [
      step("أ", "2004-07-01", "2012-06-30", 1, 1),
      step("ب", "2012-07-01", null, 1, 1),
    ];
    expect(careerSpan({ career, status: "active" }, NOW)).toEqual({
      from: 2004,
      to: 2026,
      years: 22,
    });
    expect(careerSpan({ career, status: "retired", lastYear: 2018 }, NOW)).toEqual({
      from: 2004,
      to: 2018,
      years: 14,
    });
    expect(careerSpan({ career: [] }, NOW)).toBeNull();
  });
});

describe("comparison — two attackers with full data", () => {
  const A = {
    name: "ميسي",
    profile: profile({
      position: "مهاجم",
      career: [
        step("أ", "2004-07-01", "2021-06-30", 520, 474),
        step("ب", "2021-07-01", null, 100, 40),
      ],
    }),
  };
  const B = {
    name: "رونالدو",
    profile: profile({
      position: "جناح / مهاجم",
      career: [
        step("أ", "2002-07-01", "2018-06-30", 450, 420),
        step("ب", "2018-07-01", null, 300, 100),
      ],
      nationalTeam: { name: "البرتغال", matches: 220, goals: 140, period: "2003–" },
    }),
  };
  const cmp = buildComparison(A, B, NOW);

  test("goal metrics are shown and the right side leads", () => {
    expect(cmp.goalsComparable).toBe(true);
    const ids = cmp.versus.map((m) => m.id);
    expect(ids).toEqual([
      "club_matches",
      "club_goals",
      "club_gpm",
      "nt_caps",
      "nt_goals",
      "nt_gpm",
    ]);
    const caps = cmp.versus.find((m) => m.id === "nt_caps");
    expect(caps?.leader).toBe("b");
    expect(caps?.ratioB).toBe(1);
    expect(caps?.ratioA).toBeCloseTo(100 / 220, 5);
    const gpm = cmp.versus.find((m) => m.id === "club_gpm");
    expect(gpm?.decimals).toBe(2);
    expect(gpm?.a).toBe(0.83); // 514 / 620
  });
  test("radar appears because at least three real axes exist", () => {
    expect(cmp.radar?.length).toBe(6);
  });
  test("summary only talks about the shown numbers and never crowns a winner", () => {
    const text = cmp.summary.join(" ");
    expect(text).toContain("ميسي");
    expect(text).toContain("رونالدو");
    expect(text).toContain("ولا تحسم من الأفضل");
    expect(text).not.toMatch(/الأفضل في العالم|هو الأفضل|الفائز/);
    expect(cmp.limited).toBe(false);
  });
});

describe("comparison — different positions", () => {
  const forward = { name: "مهاجم", profile: profile({ position: "مهاجم" }) };
  const defender = { name: "مدافع", profile: profile({ position: "قلب دفاع" }) };
  const cmp = buildComparison(forward, defender, NOW);
  test("no goal figures, a clear notice, shared numbers only", () => {
    expect(cmp.goalsComparable).toBe(false);
    expect(cmp.versus.map((m) => m.id)).toEqual(["club_matches", "nt_caps"]);
    expect(cmp.notices.join(" ")).toContain("مركزين مختلفين");
    expect(cmp.radar).toBeNull();
    expect(cmp.limited).toBe(false);
  });
});

describe("comparison — unknown position and keepers", () => {
  test("an unrecorded position stops goal comparison and says who", () => {
    const cmp = buildComparison(
      { name: "الأول", profile: profile({ position: null }) },
      { name: "الثاني", profile: profile({ position: "مهاجم" }) },
      NOW,
    );
    expect(cmp.goalsComparable).toBe(false);
    expect(cmp.versus.some((m) => m.id === "club_goals")).toBe(false);
    expect(cmp.notices.join(" ")).toContain("الأول");
  });
  test("two keepers: matches and caps only, with the limits stated", () => {
    const cmp = buildComparison(
      { name: "حارس 1", profile: profile({ position: "حارس مرمى" }) },
      { name: "حارس 2", profile: profile({ position: "حارس مرمى" }) },
      NOW,
    );
    expect(cmp.versus.map((m) => m.id)).toEqual(["club_matches", "nt_caps"]);
    expect(cmp.notices.join(" ")).toContain("حارسان");
  });
});

describe("comparison — missing data is hidden, never zero", () => {
  const partial = profile({
    career: [step("أ", "2010-00-00", null, 100, 10), step("ب", "2014-00-00", null, null, null)],
    nationalTeam: null,
  });
  const cmp = buildComparison(
    { name: "سعيد", profile: partial },
    { name: "خالد", profile: profile() },
    NOW,
  );
  test("rows with a missing side are dropped and explained", () => {
    expect(cmp.versus).toEqual([]);
    expect(cmp.hidden.map((h) => h.label)).toEqual([
      "المباريات مع الأندية",
      "الأهداف مع الأندية",
      "المباريات الدولية",
      "الأهداف الدولية",
    ]);
    expect(cmp.hidden[0]?.reason).toContain("سعيد");
    expect(cmp.hidden[0]?.reason).not.toContain("خالد");
    expect(cmp.limited).toBe(true);
    expect(cmp.summary[0]).toContain("لا تتوفر أرقام");
  });
  test("a tiny sample gets no per-match rate", () => {
    const small = profile({ career: [step("أ", "2020-00-00", null, 10, 5)] });
    const c = buildComparison(
      { name: "أ", profile: small },
      { name: "ب", profile: profile() },
      NOW,
    );
    expect(c.versus.some((m) => m.id === "club_gpm")).toBe(false);
    expect(c.versus.some((m) => m.id === "club_goals")).toBe(true);
  });
});

describe("comparison — closeness", () => {
  test("numbers within 8% count as close", () => {
    const c = buildComparison(
      { name: "أ", profile: profile({ career: [step("أ", "2010-00-00", null, 500, 100)] }) },
      { name: "ب", profile: profile({ career: [step("أ", "2010-00-00", null, 520, 200)] }) },
      NOW,
    );
    expect(c.versus.find((m) => m.id === "club_matches")?.leader).toBe("tie");
    expect(c.versus.find((m) => m.id === "club_goals")?.leader).toBe("b");
    expect(c.summary.join(" ")).toContain("ويتقاربان في: المباريات مع الأندية");
  });
});

describe("general information rows", () => {
  test("a row appears when either side has the value; the missing side stays null", () => {
    const c = buildComparison(
      { name: "أ", profile: profile({ height: null }) },
      { name: "ب", profile: profile({ height: "190 سم" }) },
      NOW,
    );
    const height = c.info.find((r) => r.id === "height");
    expect(height).toEqual({ id: "height", label: "الطول", a: null, b: "190 سم" });
    expect(c.info.find((r) => r.id === "span")?.a).toContain("منذ 2010");
  });
});

describe("summary and formatting", () => {
  test("empty metrics say the comparison is limited", () => {
    expect(buildSummary("أ", "ب", [])[0]).toContain("لا تتوفر أرقام");
  });
  test("match counts alone are described as career length, never as quality", () => {
    const only = buildComparison(
      { name: "أ", profile: profile({ position: "مهاجم" }) },
      {
        name: "ب",
        profile: profile({
          position: "مدافع",
          career: [step("ن", "2012-07-01", null, 150, 4)],
          nationalTeam: null,
        }),
      },
    );
    expect(only.versus.every((m) => m.id === "club_matches" || m.id === "nt_caps")).toBe(true);
    const text = only.summary.join(" ");
    expect(text).toContain("تقيس عدد المباريات فقط");
    expect(text).toContain("ولا تقيس جودة الأداء");
    expect(text).not.toContain("تميل كل المؤشرات");
  });
  test("names stay next to the numbers of the biggest gap", () => {
    const lines = buildSummary("سالم", "كارلوس", [
      {
        id: "club_goals",
        label: "الأهداف مع الأندية",
        short: "أهداف",
        basis: "",
        a: 150,
        b: 60,
        decimals: 0,
        leader: "a",
        ratioA: 1,
        ratioB: 0.4,
        relDiff: 0.6,
      },
    ]);
    expect(lines.join(" ")).toContain("سالم 150 مقابل كارلوس 60");
  });
  test("numbers are formatted for reading", () => {
    expect(formatMetric(1234, 0)).toBe("1,234");
    expect(formatMetric(0.5, 2)).toBe("0.50");
  });
});

describe("suggestions", () => {
  const zero = () => 0;
  const pool = [
    seed({ id: "k", latinName: "Keeper One", role: "keeper", fame: "known" }),
    seed({ id: "c", latinName: "Coach One", role: "coach" }),
    seed({ id: "a", latinName: "Attacker A", qid: "Q1", position: "مهاجم", nationality: "فرنسا" }),
    seed({
      id: "b",
      latinName: "Attacker B",
      qid: "Q2",
      position: "جناح أيمن",
      nationality: "مصر",
    }),
    seed({
      id: "m",
      latinName: "Midfielder",
      qid: "Q3",
      position: "لاعب وسط",
      nationality: "فرنسا",
    }),
    seed({ id: "dup", latinName: "attacker a", qid: "Q1", position: "مهاجم" }),
  ];
  test("never offers coaches, the same player twice, or the chosen one", () => {
    const base = seed({
      id: "base",
      latinName: "Base",
      qid: "Q99",
      position: "مهاجم",
      nationality: "فرنسا",
    });
    const out = buildSuggestions({
      base,
      pool,
      exclude: [seed({ id: "b", latinName: "Attacker B", qid: "Q2" })],
      random: zero,
    });
    const ids = out.map((s) => s.seed.id);
    expect(ids).not.toContain("c");
    expect(ids).not.toContain("b");
    expect(ids.filter((id) => id === "a" || id === "dup")).toHaveLength(1);
  });
  test("same position and country rank first; a keeper is pushed to the end for an outfield player", () => {
    const base = seed({
      id: "base",
      latinName: "Base",
      qid: "Q99",
      position: "مهاجم",
      nationality: "فرنسا",
    });
    const out = buildSuggestions({ base, pool, random: zero });
    expect(out[0]?.seed.id).toBe("a");
    expect(out[0]?.reason).toBe("المركز نفسه");
    expect(out[out.length - 1]?.seed.id).toBe("k");
  });
  test("a goalkeeper gets goalkeepers first", () => {
    const base = seed({ id: "base", latinName: "Base", role: "keeper" });
    const out = buildSuggestions({ base, pool, random: zero });
    expect(out[0]?.seed.id).toBe("k");
    expect(out[0]?.reason).toBe("حارس مرمى مثله");
  });
  test("players shown before come later, so new suggestions really are new", () => {
    const first = buildSuggestions({ base: null, pool, random: zero, limit: 2 });
    const next = buildSuggestions({
      base: null,
      pool,
      random: zero,
      limit: 2,
      recent: new Set(first.map((s) => s.seed.id)),
    });
    expect(next.map((s) => s.seed.id)).not.toEqual(first.map((s) => s.seed.id));
  });
  test("the random generator is repeatable", () => {
    const x = seededRng(7);
    const y = seededRng(7);
    expect([x(), x(), x()]).toEqual([y(), y(), y()]);
  });
});

describe("compare share link", () => {
  const a = { latinName: "Lionel Messi", displayName: "ميسي", qid: "Q615" };
  const b = { latinName: "Cristiano Ronaldo", displayName: "رونالدو", qid: "Q11571" };
  test("round trip rebuilds both players", () => {
    const url = new URL(buildCompareUrl(a, b, "https://x.app"));
    const params = parseCompareParams(Object.fromEntries(url.searchParams));
    const seeds = compareSeedsFromParams(params);
    expect(seeds?.a.latinName).toBe("Lionel Messi");
    expect(seeds?.a.qid).toBe("Q615");
    expect(seeds?.b.displayName).toBe("رونالدو");
  });
  test("junk, a missing side or the same player twice is rejected", () => {
    expect(parseCompareParams({ a: 5, b: "<>" })).toEqual({ b: "<>" });
    expect(compareSeedsFromParams(parseCompareParams({ a: "X~Q1~س" }))).toBeNull();
    expect(compareSeedsFromParams(parseCompareParams({ a: "X~Q1~س", b: "X~Q1~س" }))).toBeNull();
    expect(parseCompareParams({ a: "x".repeat(400) })).toEqual({});
  });
});

describe("the standing update notice", () => {
  test("says the comparisons are being updated, unfinished, and may be wrong or incomplete", () => {
    expect(UPDATE_NOTICE.title).toContain("قيد التحديث");
    expect(UPDATE_NOTICE.body).toContain("لم تكتمل");
    expect(UPDATE_NOTICE.body).toContain("أخطاء");
    expect(UPDATE_NOTICE.body).toContain("ناقصة");
  });
});
