/**
 * Suggestions while typing in the main search box: instant ones from names the app already knows,
 * then Wikidata's footballers, clubs and teams. Pure logic only (no network), shared by the screen and
 * the server so both agree on what a match is.
 */
import { foldName } from "./query-classify";

export interface Suggestion {
  /** What goes into the search box (and is searched) when the suggestion is chosen. */
  label: string;
  /** Second line: role, club or Wikidata's short description. */
  hint: string | null;
  source: "local" | "web";
  /** Wikidata item of a web suggestion. */
  qid?: string | undefined;
  /** The other spelling of the same name (Latin name, or the alias that matched), used to drop duplicates. */
  alt?: string | undefined;
}

/** What the server answers: the text it was asked about (so a late answer can be recognised) and the suggestions. */
export interface SuggestReply {
  query: string;
  suggestions: Suggestion[];
}

export const MIN_CHARS = 2;
/** Longer text is a question, not a name: the web is not asked for it (the server refuses it too). */
export const MAX_CHARS = 60;
export const MAX_ROWS = 6;
/** Rows shown at once from the instant lists; the web answer fills the rest, so rows never jump when it arrives. */
export const LOCAL_ROWS = 4;
const MAX_WEB = 8;

/**
 * How well a typed text matches a name: 0 = the name starts with it, 1 = every typed word starts a word of
 * the name, 2 = some typed word is inside a word. `null` = no match. Accents, hamza, case and punctuation
 * do not matter, and a single typed letter only counts at the start of a word.
 */
export function matchRank(query: string, name: string): number | null {
  const wanted = foldName(query).split(" ").filter(Boolean);
  const folded = foldName(name);
  const parts = folded.split(" ").filter(Boolean);
  if (wanted.length === 0 || parts.length === 0) return null;
  if (folded.startsWith(wanted.join(" "))) return 0;
  let rank = 1;
  for (const word of wanted) {
    if (parts.some((part) => part.startsWith(word))) continue;
    if (word.length >= 2 && parts.some((part) => part.includes(word))) {
      rank = 2;
      continue;
    }
    return null;
  }
  return rank;
}

export interface LocalPerson {
  latinName: string;
  displayName: string;
  role?: "player" | "keeper" | "coach" | undefined;
  club?: string | null | undefined;
}

const ROLE_HINT: Record<string, string> = { keeper: "حارس مرمى", coach: "مدرب" };

const lowest = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.min(a, b);

/**
 * Instant suggestions from names already on the device: the best matches first, ties keep the order of
 * `people` (so list the most relevant group first). One row per person, whichever spelling matched.
 */
export function localSuggestions(
  query: string,
  people: readonly LocalPerson[],
  limit = LOCAL_ROWS,
): Suggestion[] {
  const found: { person: LocalPerson; rank: number; order: number }[] = [];
  const seen = new Set<string>();
  people.forEach((person, order) => {
    const key = foldName(person.latinName);
    if (!key || seen.has(key)) return;
    const rank = lowest(matchRank(query, person.displayName), matchRank(query, person.latinName));
    if (rank === null) return;
    seen.add(key);
    found.push({ person, rank, order });
  });
  found.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return found.slice(0, limit).map(({ person }) => {
    const sameName = foldName(person.latinName) === foldName(person.displayName);
    const hint = [
      person.role ? ROLE_HINT[person.role] : undefined,
      person.club,
      sameName ? undefined : person.latinName,
    ]
      .filter((part): part is string => !!part)
      .join(" · ");
    return {
      label: person.displayName,
      hint: hint || null,
      source: "local" as const,
      ...(sameName ? {} : { alt: person.latinName }),
    };
  });
}

/** Wikidata's short descriptions that mean association football (people, clubs, teams, leagues). */
const FOOTBALL =
  /footballer|football\s+(player|manager|coach|club|team|league|referee|official|competition)|soccer|association football|كرة\s*(ال)?قدم/i;
/** ...but not the other football codes. Arabic marks them with a feminine adjective ("كرة قدم أمريكية"). */
const OTHER_CODES =
  /american football|canadian football|gridiron|australian rules|australian football|gaelic|rugby|كرة\s*(ال)?قدم\s*(ال)?(أمريكية|امريكية|كندية|أسترالية|استرالية|غيلية|غايلية)|رجبي|رغبي/i;

export function isFootballDescription(description: string | null | undefined): boolean {
  const text = (description ?? "").trim();
  return !!text && FOOTBALL.test(text) && !OTHER_CODES.test(text);
}

/** A short description fits on one line: cut at a word, add an ellipsis. */
export function clipHint(text: string | null | undefined, max = 60): string | null {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const isQid = (value: unknown): value is string =>
  typeof value === "string" && /^Q\d{1,12}$/.test(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export interface WebHit {
  qid: string;
  label: string;
  description: string | null;
  /** The label or alias that matched what was typed, and its language. */
  matched: string | null;
  matchedLanguage: string | null;
}

/** `wbsearchentities` answer → hits (invalid ids and nameless items are dropped). */
export function parseLabelHits(data: unknown): WebHit[] {
  const list = (data as { search?: unknown } | null)?.search;
  if (!Array.isArray(list)) return [];
  const hits: WebHit[] = [];
  for (const raw of list as {
    id?: unknown;
    label?: unknown;
    description?: unknown;
    match?: { language?: unknown; text?: unknown } | null;
  }[]) {
    if (!raw || !isQid(raw.id)) continue;
    const label = text(raw.label);
    if (!label) continue;
    hits.push({
      qid: raw.id,
      label,
      description: text(raw.description),
      matched: text(raw.match?.text),
      matchedLanguage: text(raw.match?.language),
    });
  }
  return hits;
}

/** Full-text search answer (`formatversion=2`) → item ids in the order found. */
export function parseFulltextIds(data: unknown): string[] {
  const list = (data as { query?: { search?: unknown } } | null)?.query?.search;
  if (!Array.isArray(list)) return [];
  return (list as { title?: unknown }[]).map((hit) => hit?.title).filter(isQid);
}

export interface Terms {
  label: string;
  description: string | null;
}

/** `wbgetentities` answer (labels and descriptions in Arabic, English as the fallback) → terms by item id. */
export function parseTerms(data: unknown): Map<string, Terms> {
  const entities = (data as { entities?: unknown } | null)?.entities;
  const out = new Map<string, Terms>();
  if (!entities || typeof entities !== "object") return out;
  const pick = (group: unknown): string | null => {
    if (!group || typeof group !== "object") return null;
    const byLanguage = group as Record<string, { value?: unknown } | undefined>;
    return (
      text(byLanguage["ar"]?.value) ??
      text(byLanguage["en"]?.value) ??
      text(Object.values(byLanguage)[0]?.value)
    );
  };
  for (const [id, entity] of Object.entries(
    entities as Record<string, { labels?: unknown; descriptions?: unknown } | undefined>,
  )) {
    if (!isQid(id) || !entity) continue;
    const label = pick(entity.labels);
    if (label) out.set(id, { label, description: pick(entity.descriptions) });
  }
  return out;
}

/**
 * The web suggestions: label-search hits whose description says football, then footballers found by
 * full text that the label search missed (a surname typed alone). Same item never twice.
 */
export function webSuggestions(
  hits: readonly WebHit[],
  fulltextIds: readonly string[],
  terms: ReadonlyMap<string, Terms>,
  limit = MAX_WEB,
): Suggestion[] {
  const out: Suggestion[] = [];
  const have = new Set<string>();
  for (const hit of hits) {
    if (have.has(hit.qid) || !isFootballDescription(hit.description)) continue;
    have.add(hit.qid);
    const differs = hit.matched && foldName(hit.matched) !== foldName(hit.label);
    out.push({
      label: hit.label,
      hint: clipHint(hit.description),
      source: "web",
      qid: hit.qid,
      ...(differs && hit.matched ? { alt: hit.matched } : {}),
    });
  }
  for (const id of fulltextIds) {
    const known = terms.get(id);
    if (have.has(id) || !known) continue;
    have.add(id);
    out.push({ label: known.label, hint: clipHint(known.description), source: "web", qid: id });
  }
  return out.slice(0, limit);
}

/** Names a row can be recognised by, so the same person from two lists shows once. */
const keysOf = (row: Suggestion): string[] =>
  [foldName(row.label), ...(row.alt ? [foldName(row.alt)] : [])].filter(Boolean);

/**
 * The rows to show: the first instant rows, then the web rows (even an earlier answer that still fits, so rows do
 * not vanish between keystrokes), and once the web has had its say, the leftover instant rows. Up to six, nobody twice.
 * The first rows never move when the web answer arrives: it only adds after them.
 */
export function mergeSuggestions(
  local: readonly Suggestion[],
  web: readonly Suggestion[],
  settled: boolean,
  limit = MAX_ROWS,
): Suggestion[] {
  const taken = new Set<string>();
  const out: Suggestion[] = [];
  const add = (row: Suggestion) => {
    const keys = keysOf(row);
    if (out.length >= limit || keys.length === 0 || keys.some((key) => taken.has(key))) return;
    keys.forEach((key) => taken.add(key));
    out.push(row);
  };
  local.slice(0, LOCAL_ROWS).forEach(add);
  web.forEach(add);
  if (settled) local.slice(LOCAL_ROWS).forEach(add);
  return out;
}

/**
 * Web rows that may be shown for what is typed now: every row of an answer for the same text, and only the
 * rows that still fit when the answer belongs to an earlier text (the person kept typing).
 */
export function usableWeb(typed: string, reply: SuggestReply | null | undefined): Suggestion[] {
  if (!reply) return [];
  if (reply.query.trim() === typed.trim()) return reply.suggestions;
  return reply.suggestions.filter(
    (row) =>
      matchRank(typed, row.label) !== null || (!!row.alt && matchRank(typed, row.alt) !== null),
  );
}

/** Where the highlight goes when the arrow keys are pressed; -1 = nothing highlighted. It wraps around at both ends. */
export function nextCursor(current: number, key: "ArrowDown" | "ArrowUp", count: number): number {
  if (count <= 0) return -1;
  if (key === "ArrowDown") return current + 1 >= count ? 0 : current + 1;
  return current <= 0 ? count - 1 : current - 1;
}
