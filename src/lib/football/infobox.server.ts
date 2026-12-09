/** The infobox of an English Wikipedia article (free, no key): one request for the wikitext of the lead section. */
import { cached } from "./cache.server";
import { parseInfobox, wikitextOf, type InfoboxFacts } from "./infobox";
import { wikiFetch } from "./wiki-fetch.server";

/** `cached` treats a stored null as "nothing stored", so "this article has no infobox" is wrapped to be remembered as well. */
interface Remembered {
  facts: InfoboxFacts | null;
}

/**
 * Facts of the football infobox of this English Wikipedia article, or null when it has none. A failed request throws
 * (and is never remembered), so the caller decides whether to go on without it.
 */
export async function infoboxFor(
  enTitle: string | null | undefined,
  refresh = false,
): Promise<InfoboxFacts | null> {
  const title = enTitle?.replace(/_/g, " ").trim();
  if (!title) return null;
  const remembered = await cached<Remembered>(
    `infobox:v1:${title}`,
    12 * 60 * 60 * 1000,
    async () => {
      const url =
        "https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&rvsection=0" +
        `&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(title)}`;
      const res = await wikiFetch(url, { timeout: 7000 });
      if (!res.ok) throw new Error(`infobox_${res.status}`);
      const text = wikitextOf(await res.json());
      return { facts: text ? parseInfobox(text) : null };
    },
    refresh,
  );
  return remembered.facts;
}
