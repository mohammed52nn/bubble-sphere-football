/** Wikipedia reads for many articles in ONE request (free, no key). Used to tell namesakes apart by who people look up now. */
import { cached } from "./cache.server";
import { articleKey, parseEnwikiTitles, parsePageviews, type Pageviews } from "./pageviews";
import type { Attention } from "./types";
import { wikiFetch } from "./wiki-fetch.server";

/** The API answers up to 50 titles per request; more are ignored on purpose (never a second request). */
const MAX_TITLES = 50;

/**
 * Reads over the last 60 days per article title. Titles with no data are simply missing from the map;
 * a failed request throws, so callers decide whether to go on without it.
 */
export async function pageviewsFor(
  titles: readonly string[],
  lang: "en" | "ar" = "en",
): Promise<Map<string, Pageviews>> {
  const unique = [...new Set(titles.map(articleKey).filter(Boolean))].slice(0, MAX_TITLES);
  if (unique.length === 0) return new Map();
  const key = `views:v1:${lang}:${[...unique].sort().join("|")}`;
  return cached(key, 12 * 60 * 60 * 1000, async () => {
    const url =
      `https://${lang}.wikipedia.org/w/api.php?action=query&prop=pageviews&pvipdays=60&format=json&formatversion=2` +
      `&titles=${encodeURIComponent(unique.join("|"))}`;
    const res = await wikiFetch(url, { timeout: 6000 });
    if (!res.ok) throw new Error(`pageviews_${res.status}`);
    return parsePageviews(await res.json());
  });
}

/**
 * How much people looked this article up in the last 60 days, for the profile's "attention" card. Null when the
 * numbers cannot be had or cover under a week (a brand-new article says little).
 */
export async function attentionFor(title: string | null | undefined, lang: "en" | "ar" = "en"): Promise<Attention | null> {
  if (!title) return null;
  const views = (await pageviewsFor([title], lang).catch(() => null))?.get(articleKey(title));
  return views && views.days >= 7 ? { total: views.total, days: views.days, series: views.series } : null;
}

/** English Wikipedia article title of each item, in ONE request (free, no key). Items without one are missing. */
async function enwikiTitlesFor(qids: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(qids.filter((id) => /^Q\d+$/.test(id)))].slice(0, MAX_TITLES);
  if (ids.length === 0) return new Map();
  // The article an item points to hardly ever changes: the answer is kept for a week.
  return cached(
    `enwiki-titles:v1:${[...ids].sort().join("|")}`,
    7 * 24 * 60 * 60 * 1000,
    async () => {
      const url =
        `https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=enwiki&format=json&formatversion=2` +
        `&ids=${encodeURIComponent(ids.join("|"))}`;
      const res = await wikiFetch(url, { timeout: 6000 });
      if (!res.ok) throw new Error(`enwiki_titles_${res.status}`);
      return parseEnwikiTitles(await res.json());
    },
  );
}

/** The two requests behind `viewsByQid`; tests give it fakes. */
export interface AttentionLoaders {
  titles: (qids: readonly string[]) => Promise<Map<string, string>>;
  views: (titles: readonly string[]) => Promise<Map<string, Pageviews>>;
}

const liveLoaders: AttentionLoaders = {
  titles: enwikiTitlesFor,
  views: (titles) => pageviewsFor(titles),
};

/** Gives up after this long: a slow answer must never slow a list down. */
const BUDGET_MS = 3500;

/**
 * Reads over the last 60 days per item id, from two small cached requests (the English article of each item, then
 * the reads of those articles). Null when the numbers cannot be had in time or at all, so the caller keeps its own
 * order. After the time is up the requests go on in the background and fill the cache for the next search.
 */
export async function viewsByQid(
  qids: readonly string[],
  loaders: AttentionLoaders = liveLoaders,
  budgetMs: number = BUDGET_MS,
): Promise<Map<string, number> | null> {
  const work = (async () => {
    const titles = await loaders.titles(qids);
    if (titles.size === 0) return null;
    const views = await loaders.views([...titles.values()]);
    const byQid = new Map<string, number>();
    for (const [qid, title] of titles) {
      const seen = views.get(articleKey(title));
      if (seen) byQid.set(qid, seen.total);
    }
    return byQid;
  })().catch(() => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
