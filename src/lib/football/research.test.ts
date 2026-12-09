import { afterEach, expect, mock, test } from "bun:test";

let factsFail = false;
let summaryCalls = 0;
mock.module("./wikidata-facts.server", () => ({
  wikidataFacts: async (_name: string, _refresh?: boolean, qid?: string) => {
    if (factsFail) throw new Error("wikidata_503");
    if (qid === "Q777")
      return { qid, birthDate: null, nationality: "مصر", position: null, height: null, club: null, foot: null, shirtNumber: null, career: [], achievements: [], deathDate: null, clubLogo: null, nationalTeam: null, titles: { ar: null, en: null } };
    if (qid === "Q555")
      return { qid, birthDate: "1996-00-00", nationality: "مصر", position: "مهاجم", height: null, club: "ليفربول", clubEn: "Liverpool F.C.", clubArticle: "Liverpool F.C.", foot: null, shirtNumber: null, career: [{ period: "2018–", club: "ليفربول", note: null }], achievements: [], deathDate: null, clubLogo: null, nationalTeam: null, titles: { ar: null, en: "Omar Nasser" } };
    if (qid === "Q999")
      return { qid, birthDate: "1940-10-23", nationality: "البرازيل", position: "مهاجم", height: "173 سم", club: null, foot: null, shirtNumber: null, career: [{ period: "1956–1974", club: "سانتوس", note: null }], achievements: [], deathDate: "2022-12-29", clubLogo: null, nationalTeam: null, titles: { ar: null, en: null } };
    return { qid: "Q1", birthDate: "1992-06-15", nationality: "مصر", position: "جناح", height: null, club: "ليفربول", foot: null, shirtNumber: null, career: [], achievements: [], deathDate: null, clubLogo: null, nationalTeam: null, titles: { ar: null, en: null } };
  },
  sitelinkTitles: async () => ({}),
}));
mock.module("./wikipedia.server", () => ({
  resolvePortrait: async () => ({ image: null, imageSource: null, pageUrl: null, bio: null }),
}));
const realNews = await import("./news.server");
mock.module("./news.server", () => ({ ...realNews, fetchArticles: async () => [] }));
mock.module("./ai-fallback.server", () => ({ aiFallbackSearch: async () => null, aiProfileSummary: async () => { summaryCalls++; return "نبذة مبنية على الحقائق الموثقة."; } }));

const { profileFor, wikipediaEvidence } = await import("./research.server");
const { cacheDrop } = await import("./cache.server");

afterEach(() => { cacheDrop(""); factsFail = false; summaryCalls = 0; });

test("a failed refresh keeps the player's known details instead of wiping them", async () => {
  const args = { latinName: "Keep Player", displayName: "لاعب" };
  const first = await profileFor(args);
  expect(first.nationality).toBe("مصر");
  factsFail = true;
  const refreshed = await profileFor({ ...args, refresh: true });
  expect(refreshed.nationality).toBe("مصر");
  expect(refreshed.birthDate).toBe("1992-06-15");
  expect(refreshed.position).toBe("جناح");
});

test("when open data is busy, a pack player's club comes from his still-open career stint", async () => {
  factsFail = true;
  const p = await profileFor({ latinName: "Achraf Hakimi", displayName: "أشرف حكيمي" });
  expect(p.club).toBe("باريس سان جيرمان");
});

test("two players with the same name keep separate profiles", async () => {
  const a = await profileFor({ latinName: "Same Name", displayName: "نفس الاسم", qid: "Q111" });
  const b = await profileFor({ latinName: "Same Name", displayName: "نفس الاسم", qid: "Q222" });
  expect(a.id).not.toBe(b.id);
});

test("a deceased legend shows his last club and age at death, never a current club", async () => {
  factsFail = false;
  const p = await profileFor({ latinName: "Old Legend", displayName: "أسطورة", qid: "Q999" });
  expect(p.status).toBe("deceased");
  expect(p.club).toBeNull();
  expect(p.lastClub).toBe("سانتوس");
  expect(p.age).toBe(82);
  expect(p.deathDate).toBe("2022-12-29");
});

test("verified facts give a free Arabic summary without asking the AI, and never alter club or birth date", async () => {
  const p = await profileFor({ latinName: "Unpacked Player", displayName: "لاعب" });
  expect(p.bio).toContain("لاعب كرة قدم من مصر");
  expect(p.bio).toContain("نادي ليفربول");
  expect(p.club).toBe("ليفربول");
  expect(p.birthDate).toBe("1992-06-15");
  expect(summaryCalls).toBe(0);
});

test("the AI writes the summary only when the verified facts are too thin for a free one", async () => {
  const p = await profileFor({ latinName: "Thin Player", displayName: "لاعب", qid: "Q777" });
  expect(p.bio).toBe("نبذة مبنية على الحقائق الموثقة.");
  expect(summaryCalls).toBe(1);
});

test("pack profiles and missing evidence never request an AI biography", async () => {
  factsFail = true;
  await profileFor({ latinName: "Mohamed Salah", displayName: "محمد صلاح" });
  await profileFor({ latinName: "Unverified Player", displayName: "لاعب" });
  expect(summaryCalls).toBe(0);
});

const infobox = (over: Record<string, unknown> = {}) => ({
  fullName: "Omar Nasser Hassan Al-Sayed",
  birthDate: "1996-03-09",
  deathDate: null,
  birthPlace: "Tanta, Egypt",
  heightCm: 178,
  position: "Right winger",
  currentClub: { name: "Liverpool", article: "Liverpool F.C." },
  shirtNumber: 11,
  nicknames: ["The Pharaoh"],
  clubs: [],
  national: [],
  ...over,
});
const attention = { total: 12000, days: 60, series: Array.from({ length: 60 }, (_, i) => 100 + i) };

test("the infobox completes a year-only birth date, a missing height and a general position, and is credited", async () => {
  const p = await profileFor(
    { latinName: "Omar Nasser", displayName: "عمر ناصر", qid: "Q555" },
    { infobox: async () => infobox(), attention: async () => attention },
  );
  expect(p.birthDate).toBe("1996-03-09");
  expect(p.height).toBe("178 سم");
  expect(p.position).toBe("جناح أيمن");
  expect(p.positions).toEqual(["جناح أيمن", "مهاجم"]);
  expect(p.shirtNumber).toBe("11");
  expect(p.fullName).toBe("Omar Nasser Hassan Al-Sayed");
  expect(p.birthPlace).toBe("Tanta, Egypt");
  expect(p.nicknames).toEqual(["The Pharaoh"]);
  expect(p.club).toBe("ليفربول"); // Wikidata's Arabic name stays; the infobox only confirmed it
  expect(p.attention?.total).toBe(12000);
  const credited = p.sources.find((s) => s.label === "صندوق المعلومات — ويكيبيديا");
  expect(credited?.url).toBe("https://en.wikipedia.org/wiki/Omar_Nasser");
  expect(p.verification?.checked).toBeGreaterThanOrEqual(2);
  expect(p.verification?.agreed).toBe(p.verification?.checked);
});

test("confidence is earned: an infobox that contradicts Wikidata lowers it", async () => {
  const agree = await profileFor(
    { latinName: "Omar Agree", displayName: "عمر", qid: "Q555" },
    { infobox: async () => infobox(), attention: async () => null },
  );
  const clash = await profileFor(
    { latinName: "Omar Clash", displayName: "عمر", qid: "Q555" },
    { infobox: async () => infobox({ position: "Defensive midfielder", currentClub: { name: "Real Madrid", article: "Real Madrid CF" } }), attention: async () => null },
  );
  expect(agree.confidence).toBeGreaterThan(clash.confidence);
  expect(clash.club).toBe("ليفربول"); // Wikidata still decides the club
  expect(clash.verification!.agreed).toBeLessThan(clash.verification!.checked);
});

test("when the Wikipedia lookups fail, the profile is still built from Wikidata", async () => {
  const boom = async () => {
    throw new Error("wikipedia_503");
  };
  const p = await profileFor({ latinName: "Omar Failing", displayName: "عمر", qid: "Q555" }, { infobox: boom, attention: boom });
  expect(p.birthDate).toBe("1996-00-00");
  expect(p.club).toBe("ليفربول");
  expect(p.attention).toBeNull();
  expect(p.sources.map((s) => s.label)).not.toContain("صندوق المعلومات — ويكيبيديا");
});

test("an article that has no infobox changes nothing and is not credited", async () => {
  const p = await profileFor({ latinName: "Omar Plain", displayName: "عمر", qid: "Q555" }, { infobox: async () => null, attention: async () => null });
  expect(p.height).toBeNull();
  expect(p.sources.map((s) => s.label)).not.toContain("صندوق المعلومات — ويكيبيديا");
});

test("nothing is requested from Wikipedia without an article title, and a coach's profile never reads the infobox", async () => {
  let infoboxCalls = 0;
  let attentionCalls = 0;
  const spy = {
    infobox: async () => {
      infoboxCalls++;
      return null;
    },
    attention: async () => {
      attentionCalls++;
      return null;
    },
  };
  await wikipediaEvidence(null, false, false, spy);
  await wikipediaEvidence("", false, false, spy);
  expect([infoboxCalls, attentionCalls]).toEqual([0, 0]);
  await wikipediaEvidence("Some Coach", false, true, spy);
  expect([infoboxCalls, attentionCalls]).toEqual([0, 1]);
  await wikipediaEvidence("Some Player", true, false, spy);
  expect([infoboxCalls, attentionCalls]).toEqual([1, 2]);
});
