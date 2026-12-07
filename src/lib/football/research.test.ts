import { afterEach, expect, mock, test } from "bun:test";

let factsFail = false;
let summaryCalls = 0;
mock.module("./wikidata-facts.server", () => ({
  wikidataFacts: async (_name: string, _refresh?: boolean, qid?: string) => {
    if (factsFail) throw new Error("wikidata_503");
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

const { profileFor } = await import("./research.server");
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

test("verified facts allow a missing biography without altering club or birth date", async () => {
  const p = await profileFor({ latinName: "Unpacked Player", displayName: "لاعب" });
  expect(p.bio).toBe("نبذة مبنية على الحقائق الموثقة.");
  expect(p.club).toBe("ليفربول");
  expect(p.birthDate).toBe("1992-06-15");
  expect(summaryCalls).toBe(1);
});

test("pack profiles and missing evidence never request an AI biography", async () => {
  factsFail = true;
  await profileFor({ latinName: "Mohamed Salah", displayName: "محمد صلاح" });
  await profileFor({ latinName: "Unverified Player", displayName: "لاعب" });
  expect(summaryCalls).toBe(0);
});
