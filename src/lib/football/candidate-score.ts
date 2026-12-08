/**
 * The hidden judge behind "who did the person mean?".
 *
 * Several free searches (label search, full-text search, Wikipedia search) each return a ranked list.
 * This module compares their candidates on four things and orders them: how well the NAME matches the
 * words typed, how widely the person is known (Wikidata language editions + Wikipedia reads), whether
 * he plays today, and how many independent searches agree. Words that name the player's club
 * ("salah liverpool") count as context, not as part of the name.
 *
 * Pure on purpose: no network, no clock (the year is a parameter), so every rule is unit-tested.
 */
import { normAr } from "./query-classify";

/** The independent searches whose answers are compared. */
export type Channel = "label" | "fulltext" | "wikipedia";

export interface Candidate {
  qid: string;
  kind: "player" | "club" | "national";
  en: string;
  ar: string | null;
  /** Labels or aliases the search itself matched on (when the channel reports them). */
  matched?: readonly string[] | undefined;
  /** Number of Wikipedia language editions of this item (Wikidata sitelinks). */
  links: number;
  /** Wikipedia reads over the last 60 days; null/undefined when unknown. */
  views?: number | null | undefined;
  clubAr?: string | null | undefined;
  clubEn?: string | null | undefined;
  birthYear?: number | null | undefined;
  deceased?: boolean | undefined;
  /** Position (0 = best) of this item in each search channel that returned it. */
  ranks?: Readonly<Partial<Record<Channel, number>>> | undefined;
}

export interface Ranked<T extends Candidate> {
  item: T;
  score: number;
  /** Share of the typed words that the candidate's name (or club) explains, 0–1. */
  cover: number;
  name: number;
  fame: number;
  /** True when the name really matches, or a search channel itself ranked the item near the top. */
  admissible: boolean;
}

/** Words that appear in many club names and say nothing about which club. */
const GENERIC_CLUB_WORDS = new Set([
  "fc",
  "f",
  "c",
  "cf",
  "ac",
  "a",
  "sc",
  "s",
  "afc",
  "club",
  "de",
  "the",
  "نادي",
  "فريق",
]);

/** Folded words of a name: accents, hamza, case, punctuation and the Arabic "ال" do not matter. */
export function nameTokens(text: string): string[] {
  return normAr(text)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.replace(/^ال(?=\p{L}{3,})/u, ""));
}

/** True when `a` can become `b` with at most `max` single-letter edits (tiny strings only). */
function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      row.push(value);
      if (value < best) best = value;
    }
    if (best > max) return false;
    previous = row;
  }
  return (previous[b.length] ?? max + 1) <= max;
}

/** How well one typed word matches one name word: 1 exact, .85 start of the word, .8/.72 one/two slips. */
export function tokenMatch(query: string, name: string): number {
  if (query === name) return 1;
  if (query.length >= 3 && name.startsWith(query)) return 0.85;
  const allowed = query.length >= 8 ? 2 : query.length >= 5 ? 1 : 0;
  if (allowed > 0 && withinEdits(query, name, allowed)) return allowed === 1 ? 0.8 : 0.72;
  return 0;
}

/** `q`: how much of the typed words the name explains. `n`: how much of the name the typed words cover. */
function coverage(query: readonly string[], name: readonly string[]): { q: number; n: number } {
  if (!query.length || !name.length) return { q: 0, n: 0 };
  let sum = 0;
  for (const token of query) sum += Math.max(0, ...name.map((word) => tokenMatch(token, word)));
  const named = name.filter((word) =>
    query.some((token) => tokenMatch(token, word) >= 0.72),
  ).length;
  return { q: sum / query.length, n: named / name.length };
}

/** Best match of the typed words against any of the candidate's names: `name` is 0–1, `cover` the q share. */
export function nameScore(
  query: readonly string[],
  names: readonly string[],
): { name: number; cover: number } {
  let best = { name: 0, cover: 0 };
  for (const text of names) {
    const { q, n } = coverage(query, nameTokens(text));
    const name = q * (0.7 + 0.3 * n);
    if (name > best.name) best = { name, cover: q };
  }
  return best;
}

const LINKS_TOP = Math.log1p(250);
const VIEWS_LOW = Math.log(2_000);
const VIEWS_SPAN = Math.log(4_000_000) - VIEWS_LOW;

/**
 * 0–1 "how widely known". Language editions are slow-moving (legends keep them); Wikipedia reads show
 * who people look up now. With both, they count equally.
 */
export function fameOf(links: number, views?: number | null): number {
  const fromLinks = Math.min(1, Math.log1p(Math.max(0, links)) / LINKS_TOP);
  if (views === null || views === undefined || !Number.isFinite(views)) return fromLinks;
  const fromViews = Math.min(
    1,
    Math.max(0, (Math.log(Math.max(1, views)) - VIEWS_LOW) / VIEWS_SPAN),
  );
  return 0.5 * fromLinks + 0.5 * fromViews;
}

/** A player who plays today beats a retired namesake when the rest is equal. */
function activityOf(candidate: Candidate, year: number): number {
  if (candidate.kind !== "player") return 0.6;
  if (candidate.deceased) return 0;
  if (candidate.clubAr || candidate.clubEn) return 1;
  if (candidate.birthYear && candidate.birthYear >= year - 38) return 0.5;
  return 0.1;
}

/** Reciprocal-rank agreement of the searches that returned the item: one first place = .5, two = 1. */
function agreementOf(ranks: Candidate["ranks"]): number {
  let sum = 0;
  for (const rank of Object.values(ranks ?? {}))
    if (typeof rank === "number") sum += 1 / (10 + rank);
  return Math.min(1, sum / 0.2);
}

function clubWords(candidate: Candidate): Set<string> {
  const words = new Set<string>();
  for (const text of [candidate.clubAr, candidate.clubEn])
    for (const token of nameTokens(text ?? ""))
      if (!GENERIC_CLUB_WORDS.has(token)) words.add(token);
  return words;
}

/**
 * Typed words that name the candidate's club are context ("salah liverpool"): they are taken out of
 * the name comparison and earn a small bonus. At least one word always stays, and a word that is part
 * of the candidate's own name never counts as club context.
 */
function splitContext(
  tokens: readonly string[],
  candidate: Candidate,
  names: readonly string[],
): { rest: string[]; hits: number } {
  if (tokens.length < 2) return { rest: [...tokens], hits: 0 };
  const club = clubWords(candidate);
  if (club.size === 0) return { rest: [...tokens], hits: 0 };
  const own = new Set(names.flatMap(nameTokens));
  const rest: string[] = [];
  let hits = 0;
  for (const token of tokens) {
    if (!own.has(token) && [...club].some((word) => tokenMatch(token, word) >= 0.85)) hits++;
    else rest.push(token);
  }
  return rest.length ? { rest, hits } : { rest: [...tokens], hits: 0 };
}

/**
 * Order candidates, most probable first. `score = cover³ × (name, fame, activity, agreement, context)`:
 * the cube makes a candidate that explains only half of what was typed lose to one that explains all
 * of it, however famous the first one is ("Mohamed Salah Mahsoub" is not Mohamed Salah).
 */
export function rankCandidates<T extends Candidate>(
  query: string,
  items: readonly T[],
  year = new Date().getUTCFullYear(),
): Ranked<T>[] {
  const typed = nameTokens(query);
  const ranked = items.map((item): Ranked<T> => {
    const names = [item.en, item.ar ?? "", ...(item.matched ?? [])].filter(Boolean);
    const { rest, hits } = splitContext(typed, item, names);
    let { name, cover } = nameScore(rest, names);
    const ranks = item.ranks ?? {};
    // A full-text search can match words the label does not show (a nickname, a spelling in another script):
    // when such a search put the item among its first three, do not treat the name as unrelated.
    const trusted = (ranks.fulltext ?? 99) <= 2 || (ranks.wikipedia ?? 99) <= 2;
    if (trusted && cover < 0.6) {
      cover = 0.6;
      name = Math.max(name, 0.5);
    }
    const fame = fameOf(item.links, item.views);
    const base =
      0.28 * name +
      0.46 * fame +
      0.05 * activityOf(item, year) +
      0.12 * agreementOf(item.ranks) +
      0.09 * (hits > 0 ? 1 : 0);
    return {
      item,
      score: cover ** 3 * base,
      cover,
      name,
      fame,
      admissible: cover >= 0.5 || ranks.label !== undefined || trusted,
    };
  });
  return ranked.sort((a, b) => b.score - a.score || b.item.links - a.item.links);
}

/** Other well-known people who answer to the same typed name, after the first choice (at most `limit`). */
export function notableNamesakes<T extends Candidate>(
  ranked: readonly Ranked<T>[],
  limit = 3,
): Ranked<T>[] {
  const [top, ...others] = ranked;
  if (!top) return [];
  return others
    .filter(
      (entry) =>
        entry.admissible &&
        entry.item.kind === "player" &&
        entry.score >= top.score * 0.5 &&
        (entry.item.links >= 10 || (entry.item.views ?? 0) >= 20_000),
    )
    .slice(0, limit);
}

/** True when the first choice clearly beats the second: no need to spend a request on reads to decide. */
export function isClearWinner<T extends Candidate>(
  ranked: readonly Ranked<T>[],
  gap = 0.2,
): boolean {
  const [first, second] = ranked;
  if (!first) return false;
  return !second || first.score - second.score >= gap;
}
