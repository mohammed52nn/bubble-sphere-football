/// <reference types="bun" />
import { afterEach, expect, mock, test } from "bun:test";

let factsFail = false;
mock.module("./wikidata-facts.server", () => ({
  wikidataFacts: async () => {
    if (factsFail) throw new Error("wikidata_503");
    return { qid: "Q1", birthDate: "1992-06-15", nationality: "مصر", position: "جناح", height: null, club: "ليفربول", foot: null, shirtNumber: null, career: [], achievements: [], titles: { ar: null, en: null } };
  },
  sitelinkTitles: async () => ({}),
}));
mock.module("./wikipedia.server", () => ({
  resolvePortrait: async () => ({ image: null, imageSource: null, pageUrl: null, bio: null }),
}));
const realNews = await import("./news.server");
mock.module("./news.server", () => ({ ...realNews, fetchArticles: async () => [] }));

const { profileFor } = await import("./research.server");
const { cacheDrop } = await import("./cache.server");

afterEach(() => cacheDrop(""));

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
