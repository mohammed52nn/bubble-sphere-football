/**
 * Web suggestions while typing: Wikidata only (free, no keys). Everything here is optional: a failing
 * or slow service gives no web suggestions, never an error, and a failure is never remembered as "nothing found".
 */
import { cached } from "./cache.server";
import { foldName, plainTerms } from "./query-classify";
import {
  MIN_CHARS,
  parseFulltextIds,
  parseLabelHits,
  parseTerms,
  webSuggestions,
  type SuggestReply,
  type Suggestion,
  type Terms,
} from "./suggest";
import { wikiFetch } from "./wiki-fetch.server";

/** The three Wikidata requests, as functions so tests can answer them without a network. */
export interface SuggestLoaders {
  /** Labels and aliases that start with the text (`wbsearchentities`), shown in Arabic where Wikidata has it. */
  labels(text: string, language: "ar" | "en"): Promise<unknown>;
  /** Footballers whose name has these words anywhere in it. */
  fulltext(terms: string): Promise<unknown>;
  /** Arabic (or English) label and description of these items. */
  terms(ids: string[]): Promise<unknown>;
}

const API = "https://www.wikidata.org/w/api.php";
const enc = encodeURIComponent;

async function json(url: string): Promise<unknown> {
  const res = await wikiFetch(url, { timeout: 5000 });
  if (!res.ok) throw new Error(`wikidata_${res.status}`);
  return res.json();
}

export const liveLoaders: SuggestLoaders = {
  labels: (text, language) =>
    json(
      `${API}?action=wbsearchentities&format=json&type=item&limit=8&language=${language}&uselang=ar&search=${enc(text)}`,
    ),
  fulltext: (terms) =>
    json(
      `${API}?action=query&list=search&srnamespace=0&srlimit=6&srprop=&format=json&formatversion=2&srsearch=${enc(`${terms} haswbstatement:P106=Q937857`)}`,
    ),
  terms: (ids) =>
    json(
      `${API}?action=wbgetentities&format=json&formatversion=2&props=${enc("labels|descriptions")}&languages=${enc("ar|en")}&languagefallback=1&ids=${enc(ids.join("|"))}`,
    ),
};

const TTL = 10 * 60 * 1000;
const isArabic = (text: string) => /[؀-ۿ]/.test(text);

async function lookup(text: string, loaders: SuggestLoaders): Promise<Suggestion[]> {
  const [labels, fulltext] = await Promise.allSettled([
    loaders.labels(text, isArabic(text) ? "ar" : "en"),
    loaders.fulltext(text),
  ]);
  // The service itself failed (not "nothing matched"): the caller must see it, so that it is not remembered.
  if (labels.status === "rejected" && fulltext.status === "rejected") throw labels.reason;
  const hits = labels.status === "fulfilled" ? parseLabelHits(labels.value) : [];
  const ids = fulltext.status === "fulfilled" ? parseFulltextIds(fulltext.value) : [];
  const listed = new Set(hits.map((hit) => hit.qid));
  const missing = ids.filter((id) => !listed.has(id));
  const terms: Map<string, Terms> = missing.length
    ? await loaders
        .terms(missing)
        .then(parseTerms)
        .catch(() => new Map<string, Terms>())
    : new Map<string, Terms>();
  return webSuggestions(hits, ids, terms);
}

/**
 * Suggestions for what is being typed. The answer repeats the text it was asked about, so the screen can
 * tell a late answer for an earlier text from the one it is waiting for.
 */
export async function suggest(
  query: string,
  loaders: SuggestLoaders = liveLoaders,
): Promise<SuggestReply> {
  const text = plainTerms(query);
  const reply = (suggestions: Suggestion[]): SuggestReply => ({ query: query.trim(), suggestions });
  if (text.length < MIN_CHARS) return reply([]);
  try {
    return reply(await cached(`suggest:v1:${foldName(text)}`, TTL, () => lookup(text, loaders)));
  } catch {
    return reply([]);
  }
}
