/**
 * Wikipedia reads ("page views") per article, read from the answer of the free MediaWiki action
 * `action=query&prop=pageviews` (last 60 days, one value per day). Pure parsing only: the request lives
 * in `popularity.server.ts`. Reads are a public, key-free measure of who people look up right now.
 */

export interface Pageviews {
  /** Sum of the days that have a number. */
  total: number;
  /** Number of days in `series`. */
  days: number;
  /** Daily reads, oldest first, without the not-yet-published days at both ends. */
  series: number[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** "Lionel_Messi" and "Lionel Messi" are the same article. */
export const articleKey = (title: string): string => title.replace(/_/g, " ").trim();

function seriesOf(raw: unknown): number[] {
  if (!isRecord(raw)) return [];
  const days = Object.keys(raw)
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
  const values = days.map((day) => {
    const value = raw[day];
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  });
  // The newest days are often not published yet, and a young article has no reads before it existed.
  let start = 0;
  let end = values.length;
  while (start < end && values[start] === null) start++;
  while (end > start && values[end - 1] === null) end--;
  return values.slice(start, end).map((value) => value ?? 0);
}

/** Title → reads, for every article in the answer that has at least one day of data. Bad input gives an empty map. */
export function parsePageviews(data: unknown): Map<string, Pageviews> {
  const out = new Map<string, Pageviews>();
  const pages: unknown =
    isRecord(data) && isRecord(data["query"]) ? data["query"]["pages"] : undefined;
  // formatversion=2 sends a list of pages; the older format sends an object keyed by page id.
  const list: unknown[] = Array.isArray(pages)
    ? pages
    : isRecord(pages)
      ? Object.values(pages)
      : [];
  for (const page of list) {
    if (!isRecord(page) || typeof page["title"] !== "string") continue;
    const series = seriesOf(page["pageviews"]);
    if (series.length === 0) continue;
    out.set(articleKey(page["title"]), {
      total: series.reduce((sum, value) => sum + value, 0),
      days: series.length,
      series,
    });
  }
  return out;
}
