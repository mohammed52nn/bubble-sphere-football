/**
 * Wikipedia reads ("page views") per article, read from the answer of the free MediaWiki action
 * `action=query&prop=pageviews` (last 60 days, one value per day). Pure parsing and ordering only: the
 * requests live in `popularity.server.ts`. Reads are a public, key-free measure of who people look up right now.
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

/**
 * Item id → title of its English Wikipedia article, from `action=wbgetentities&props=sitelinks&sitefilter=enwiki`.
 * Items without an English article are missing; bad input gives an empty map.
 */
export function parseEnwikiTitles(data: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const entities = isRecord(data) ? data["entities"] : undefined;
  if (!isRecord(entities)) return out;
  for (const [id, entity] of Object.entries(entities)) {
    if (!/^Q\d+$/.test(id) || !isRecord(entity)) continue;
    const links = entity["sitelinks"];
    const link = isRecord(links) ? links["enwiki"] : undefined;
    const title = isRecord(link) ? link["title"] : undefined;
    if (typeof title === "string" && title.trim()) out.set(id, title.trim());
  }
  return out;
}

/**
 * Puts the players people look up most (their reads over 60 days) first. Players with no number keep their old
 * order after the others. When the numbers cover under half of the list they say too little to trust, and null is
 * returned so the caller keeps the order it had.
 */
export function rankByViews<T extends { qid?: string | undefined }>(
  hits: readonly T[],
  views: ReadonlyMap<string, number> | null,
): T[] | null {
  if (!views || hits.length === 0) return null;
  const viewsOf = (hit: T): number | undefined =>
    hit.qid === undefined ? undefined : views.get(hit.qid);
  const known = hits.filter((hit) => viewsOf(hit) !== undefined);
  if (known.length * 2 < hits.length) return null;
  const unknown = hits.filter((hit) => viewsOf(hit) === undefined);
  // `sort` is stable: players with equal reads keep the order they came in.
  return [...known].sort((a, b) => (viewsOf(b) ?? 0) - (viewsOf(a) ?? 0)).concat(unknown);
}
