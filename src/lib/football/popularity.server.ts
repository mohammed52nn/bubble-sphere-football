/** Wikipedia reads for many articles in ONE request (free, no key). Used to tell namesakes apart by who people look up now. */
import { cached } from "./cache.server";
import { articleKey, parsePageviews, type Pageviews } from "./pageviews";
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
