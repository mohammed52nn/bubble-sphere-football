import { expect, test } from "bun:test";
import {
  fameOf,
  isClearWinner,
  nameScore,
  nameTokens,
  notableNamesakes,
  rankCandidates,
  tokenMatch,
  type Candidate,
} from "./candidate-score";

const player = (over: Partial<Candidate> & Pick<Candidate, "qid" | "en">): Candidate => ({
  kind: "player",
  ar: null,
  links: 20,
  ...over,
});

// Realistic orders of magnitude: stars have 150–300 language editions and millions of reads in 60 days.
const cristiano = player({
  qid: "Q11571",
  en: "Cristiano Ronaldo",
  ar: "كريستيانو رونالدو",
  links: 270,
  views: 5_000_000,
  clubAr: "النصر",
  clubEn: "Al Nassr FC",
  birthYear: 1985,
  ranks: { label: 4, fulltext: 0 },
});
const nazario = player({
  qid: "Q529207",
  en: "Ronaldo",
  ar: "رونالدو",
  links: 120,
  views: 600_000,
  birthYear: 1976,
  ranks: { label: 0, fulltext: 1 },
});
const obscure = player({
  qid: "Q999",
  en: "Obscure Ronaldo",
  links: 3,
  views: 800,
  ranks: { label: 2 },
});

test("names are folded: accents, hamza, case, punctuation and the Arabic article do not matter", () => {
  expect(nameTokens("Kylian Mbappé")).toEqual(["kylian", "mbappe"]);
  expect(nameTokens("Son Heung-min")).toEqual(["son", "heung", "min"]);
  expect(nameTokens("سالم الدوسري")).toEqual(["سالم", "دوسري"]);
  expect(nameTokens("  ")).toEqual([]);
});

test("one word against one name word: exact, start of the word, one slip, nothing", () => {
  expect(tokenMatch("salah", "salah")).toBe(1);
  expect(tokenMatch("moha", "mohamed")).toBe(0.85);
  expect(tokenMatch("mbape", "mbappe")).toBe(0.8);
  expect(tokenMatch("ali", "ahmed")).toBe(0);
  expect(tokenMatch("ab", "abc")).toBe(0); // too short to be a start or a slip
  // long words forgive two slips, but score a little lower than a single slip
  expect(tokenMatch("alexandr", "alexander")).toBe(0.72);
  // 7 letters forgive only one slip: two missing letters are too many
  expect(tokenMatch("alxandr", "alexander")).toBe(0);
});

test("a name that explains every typed word scores higher than one that explains half", () => {
  expect(nameScore(nameTokens("mohamed salah"), ["Mohamed Salah"]).cover).toBe(1);
  expect(nameScore(nameTokens("mohamed salah"), ["Mohamed Elneny"]).cover).toBe(0.5);
  // the same words in another order are the same name
  expect(nameScore(nameTokens("salah mohamed"), ["Mohamed Salah"]).name).toBe(1);
  // a part of the name is a good, but not a perfect, match
  const partial = nameScore(nameTokens("salah"), ["Mohamed Salah"]);
  expect(partial.cover).toBe(1);
  expect(partial.name).toBeCloseTo(0.85, 5);
});

test("fame grows with language editions and with reads, and reads alone cannot beat editions by much", () => {
  expect(fameOf(0)).toBe(0);
  expect(fameOf(250)).toBe(1);
  expect(fameOf(1000)).toBe(1);
  expect(fameOf(100)).toBeLessThan(fameOf(200));
  expect(fameOf(60, 400_000)).toBeGreaterThan(fameOf(60, 4_000));
  expect(fameOf(60, null)).toBe(fameOf(60));
  expect(fameOf(60, Number.NaN)).toBe(fameOf(60));
});

test('"ronaldo": today\'s star is the first answer even when the search lists the namesake first', () => {
  const ranked = rankCandidates("ronaldo", [nazario, obscure, cristiano], 2026);
  expect(ranked.map((r) => r.item.qid)).toEqual(["Q11571", "Q529207", "Q999"]);
  // the retired legend and the obscure namesake are shown differently
  expect(notableNamesakes(ranked).map((r) => r.item.qid)).toEqual(["Q529207"]);
});

test("the same works in Arabic, where the article and spelling differ", () => {
  const ranked = rankCandidates("رونالدو", [nazario, cristiano], 2026);
  expect(ranked[0]?.item.qid).toBe("Q11571");
  expect(ranked.every((r) => r.admissible)).toBe(true);
});

test('"Pelé": the legend beats an active namesake who has a quarter of the fame', () => {
  const pele = player({
    qid: "Q361",
    en: "Pelé",
    ar: "بيليه",
    links: 200,
    views: 400_000,
    deceased: true,
    ranks: { label: 0 },
  });
  const young = player({
    qid: "Q777",
    en: "Pelé",
    links: 25,
    views: 5_000,
    clubEn: "Some FC",
    birthYear: 1991,
    ranks: { label: 1 },
  });
  expect(rankCandidates("Pelé", [young, pele], 2026)[0]?.item.qid).toBe("Q361");
});

test("a full name that fits an obscure player beats a famous player who only shares two of the three words", () => {
  const salah = player({
    qid: "Q1",
    en: "Mohamed Salah",
    ar: "محمد صلاح",
    links: 150,
    views: 1_500_000,
    clubEn: "Liverpool F.C.",
    birthYear: 1992,
    ranks: { label: 1 },
  });
  const exact = player({
    qid: "Q2",
    en: "Mohamed Salah Mahsoub",
    links: 4,
    views: 900,
    ranks: { label: 0 },
  });
  expect(rankCandidates("mohamed salah mahsoub", [salah, exact], 2026)[0]?.item.qid).toBe("Q2");
  // while the plain name still gives the star
  expect(rankCandidates("mohamed salah", [exact, salah], 2026)[0]?.item.qid).toBe("Q1");
});

test('a club word is context: "salah liverpool" finds the Liverpool player, not a more famous Salah elsewhere', () => {
  const salah = player({
    qid: "Q1",
    en: "Mohamed Salah",
    links: 150,
    clubEn: "Liverpool F.C.",
    clubAr: "ليفربول",
    birthYear: 1992,
    ranks: { wikipedia: 0 },
  });
  const other = player({
    qid: "Q3",
    en: "Salah Abdelhamid",
    links: 190,
    clubEn: "Al Ahly SC",
    birthYear: 1990,
    ranks: { wikipedia: 1 },
  });
  const ranked = rankCandidates("salah liverpool", [other, salah], 2026);
  expect(ranked[0]?.item.qid).toBe("Q1");
  expect(ranked[0]?.cover).toBe(1);
  expect(ranked[1]?.cover).toBeLessThan(1);
});

test('a single word is never read as a club: "liverpool" alone stays a name search', () => {
  const club: Candidate = {
    qid: "Q1130849",
    kind: "club",
    en: "Liverpool F.C.",
    ar: "ليفربول",
    links: 200,
    ranks: { label: 0 },
  };
  const teammate = player({
    qid: "Q1",
    en: "Mohamed Salah",
    links: 150,
    clubEn: "Liverpool F.C.",
    birthYear: 1992,
    ranks: { label: 5 },
  });
  const ranked = rankCandidates("liverpool", [teammate, club], 2026);
  expect(ranked[0]?.item.qid).toBe("Q1130849");
});

test("a slip of the pen still finds the player and is admissible", () => {
  const mbappe = player({
    qid: "Q5",
    en: "Kylian Mbappé",
    ar: "كيليان مبابي",
    links: 200,
    ranks: { label: 0 },
  });
  const [first] = rankCandidates("mbape", [mbappe], 2026);
  expect(first?.cover).toBeCloseTo(0.8, 5);
  expect(first?.admissible).toBe(true);
});

test("Arabic nicknames: a matched alias counts as the name", () => {
  const messi = player({
    qid: "Q615",
    en: "Lionel Messi",
    ar: "ليونيل ميسي",
    matched: ["ميسي"],
    links: 300,
    ranks: { label: 0 },
  });
  const [first] = rankCandidates("ميسي", [messi], 2026);
  expect(first?.name).toBe(1);
});

test("the full-text search can vouch for a candidate whose label does not show the typed words", () => {
  const hidden = player({ qid: "Q8", en: "Mo Salah", links: 150, ranks: { fulltext: 0 } });
  const [first] = rankCandidates("الفرعون المصري", [hidden], 2026);
  expect(first?.admissible).toBe(true);
  expect(first?.score).toBeGreaterThan(0);
});

test("a candidate nobody ranked and whose name does not fit is not admissible", () => {
  const stray = player({ qid: "Q9", en: "Someone Else", links: 80 });
  const [first] = rankCandidates("haaland", [stray], 2026);
  expect(first?.admissible).toBe(false);
});

test("more reads decide between two equally wide-known namesakes", () => {
  const a = player({
    qid: "Q20",
    en: "David Silva",
    links: 90,
    views: 120_000,
    ranks: { label: 0 },
  });
  const b = player({
    qid: "Q21",
    en: "Bernardo Silva",
    links: 90,
    views: 900_000,
    clubEn: "Man City",
    birthYear: 1994,
    ranks: { label: 1 },
  });
  expect(rankCandidates("silva", [a, b], 2026)[0]?.item.qid).toBe("Q21");
});

test("a clear winner needs no extra request, a close race does", () => {
  const clear = rankCandidates("ronaldo", [cristiano, obscure], 2026);
  expect(isClearWinner(clear)).toBe(true);
  const close = rankCandidates("silva", [
    player({ qid: "Q20", en: "David Silva", links: 90, ranks: { label: 0 } }),
    player({ qid: "Q21", en: "Bernardo Silva", links: 88, ranks: { label: 1 } }),
  ]);
  expect(isClearWinner(close)).toBe(false);
  expect(isClearWinner([])).toBe(false);
});

test("ordering is stable when scores tie: more editions first", () => {
  const a = player({ qid: "Q30", en: "Ali Khan", links: 30, ranks: { label: 0 } });
  const b = player({ qid: "Q31", en: "Ali Khan", links: 31, ranks: { label: 0 } });
  expect(rankCandidates("ali khan", [a, b], 2026).map((r) => r.item.qid)).toEqual(["Q31", "Q30"]);
});

test("namesakes: only admissible players that are not far behind and not obscure", () => {
  const ranked = rankCandidates(
    "ronaldo",
    [cristiano, nazario, obscure, { ...nazario, qid: "Q500", kind: "club" }],
    2026,
  );
  const ids = notableNamesakes(ranked, 3).map((r) => r.item.qid);
  expect(ids).toContain("Q529207");
  expect(ids).not.toContain("Q999");
  expect(ids).not.toContain("Q500"); // a club is not a namesake
  expect(notableNamesakes([])).toEqual([]);
});
