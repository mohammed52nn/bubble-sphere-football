/**
 * The hidden comparison between sources.
 *
 * Every fact can come from several places: the built-in pack, Wikidata, the Wikipedia infobox and the
 * profile saved earlier. Instead of "the first one wins", each source casts a weighted vote; claims that
 * say the same thing are grouped (a year-only birth date agrees with a full one, 175 cm agrees with
 * 176 cm); impossible values are thrown away; the heaviest group wins and a tie goes to the source we
 * trust most for that field. What agreed and what clashed is kept, so the confidence shown to the
 * person is earned from real comparisons instead of being a fixed number.
 *
 * Pure: no network, no clock unless one is passed in.
 */
import { normAr } from "./query-classify";
import { positionClass } from "./positions";

export type Source = "pack" | "wikidata" | "wikipedia" | "earlier";

/** How much one source's vote counts. "earlier" is our own old answer: it can fill a gap but never confirms anything. */
export const WEIGHT: Record<Source, number> = {
  pack: 1,
  wikidata: 1,
  wikipedia: 0.9,
  earlier: 0.4,
};

export interface Claim<T> {
  source: Source;
  value: T | null | undefined;
}

export interface Verdict<T> {
  /** The most probable value, or null when no source said anything usable. */
  value: T | null;
  /** Every claim in the winning group (best first): lets a caller show, say, all the positions he is said to play. */
  members: T[];
  /** Sources whose claim agrees with the winner. */
  support: Source[];
  /** Sources whose usable claim contradicts the winner. */
  against: Source[];
  /** Two or more independent sources said something that can be compared. */
  compared: boolean;
  /** Compared, and nobody contradicts the winner. */
  agreed: boolean;
}

export interface Rules<T> {
  /** Order of trust, best first: breaks ties and decides which claim seeds a group. */
  order: readonly Source[];
  /** Is this value possible at all (a height of 4 cm is not)? */
  plausible?: (value: T) => boolean;
  /** Do two claims say the same thing, within the noise of this field? */
  same: (a: T, b: T) => boolean;
  /** Can the two claims be compared at all (a Latin name and an Arabic one cannot)? Incomparable claims never contradict. */
  comparable?: (a: T, b: T) => boolean;
  /** Which of two agreeing values is better to show (the more detailed)? Negative means `a`. */
  better?: (a: T, b: T) => number;
}

function emptyVerdict<T>(): Verdict<T> {
  return { value: null, members: [], support: [], against: [], compared: false, agreed: false };
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

interface Usable<T> {
  source: Source;
  value: T;
}

/** Usable claims in order of trust. Our own old answer is used only when no live source has anything. */
function usableClaims<T>(
  claims: readonly Claim<T>[],
  order: readonly Source[],
  plausible?: (value: T) => boolean,
): Usable<T>[] {
  const rank = (source: Source) => {
    const index = order.indexOf(source);
    return index < 0 ? order.length : index;
  };
  const usable = claims
    .filter((claim): claim is Usable<T> => claim.value !== null && claim.value !== undefined)
    .filter((claim) => (plausible ? plausible(claim.value) : true))
    .sort((a, b) => rank(a.source) - rank(b.source));
  const live = usable.filter((claim) => claim.source !== "earlier");
  return live.length ? live : usable;
}

/** Groups the claims, lets the heaviest group win, and records who agreed and who did not. */
export function decide<T>(claims: readonly Claim<T>[], rules: Rules<T>): Verdict<T> {
  const pool = usableClaims(claims, rules.order, rules.plausible);
  if (!pool.length) return emptyVerdict<T>();

  const groups: { seed: T; claims: Usable<T>[] }[] = [];
  for (const claim of pool) {
    const home = groups.find((group) => rules.same(claim.value, group.seed));
    if (home) home.claims.push(claim);
    else groups.push({ seed: claim.value, claims: [claim] });
  }
  // A source that lists several different answers (three positions on Wikidata) splits its vote among them
  // instead of voting fully for each, so one source can never outweigh two that agree with each other.
  const perSource = new Map<Source, number>();
  for (const claim of pool) perSource.set(claim.source, (perSource.get(claim.source) ?? 0) + 1);
  const weight = (group: { claims: Usable<T>[] }) =>
    group.claims.reduce(
      (sum, claim) => sum + WEIGHT[claim.source] / (perSource.get(claim.source) ?? 1),
      0,
    );
  let winner = groups[0]!;
  for (const group of groups) if (weight(group) > weight(winner) + 1e-9) winner = group;

  const members = winner.claims.map((claim) => claim.value);
  const value = rules.better ? [...members].sort(rules.better)[0]! : winner.seed;
  const support = unique(winner.claims.map((claim) => claim.source));
  const comparable = (a: T, b: T) => (rules.comparable ? rules.comparable(a, b) : true);
  const against = unique(
    groups
      .filter((group) => group !== winner)
      .flatMap((group) => group.claims)
      .filter((claim) => comparable(claim.value, winner.seed))
      .map((claim) => claim.source),
  ).filter((source) => !support.includes(source));

  const compared = pool.some((a) =>
    pool.some((b) => a.source !== b.source && comparable(a.value, b.value)),
  );
  return { value, members, support, against, compared, agreed: compared && against.length === 0 };
}

/**
 * Appearances and goals only ever grow, so when two sources differ the larger one is the fresher (or more
 * complete) count and the smaller one is stale. Sources count as agreeing when they are within 10%.
 */
export function decideCounter(
  claims: readonly Claim<number>[],
  plausible: (n: number) => boolean,
): Verdict<number> {
  const pool = usableClaims(
    claims,
    ["wikidata", "wikipedia", "pack", "earlier"],
    (n) => Number.isFinite(n) && plausible(n),
  );
  if (!pool.length) return emptyVerdict<number>();
  const top = Math.max(...pool.map((claim) => claim.value));
  const tolerance = Math.max(2, Math.round(top * 0.1));
  const near = pool.filter((claim) => top - claim.value <= tolerance);
  const support = unique(near.map((claim) => claim.source));
  const against = unique(
    pool.filter((claim) => top - claim.value > tolerance).map((claim) => claim.source),
  ).filter((source) => !support.includes(source));
  const compared = unique(pool.map((claim) => claim.source)).length >= 2;
  return {
    value: top,
    members: near.map((claim) => claim.value),
    support,
    against,
    compared,
    agreed: compared && against.length === 0,
  };
}

/* ------------------------------ birth date ------------------------------ */

const dateParts = (iso: string): [number, number, number] | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const knownParts = (iso: string) => {
  const p = dateParts(iso);
  return p ? 1 + (p[1] > 0 ? 1 : 0) + (p[1] > 0 && p[2] > 0 ? 1 : 0) : 0;
};

/** Birth dates ("1992-06-15"; "00" for an unknown month or day). A year-only date agrees with a full one in that year. */
export function birthDateRules(now: Date = new Date()): Rules<string> {
  return {
    order: ["wikidata", "pack", "wikipedia", "earlier"],
    plausible: (iso) => {
      const p = dateParts(iso);
      return p !== null && p[0] >= 1890 && p[0] <= now.getUTCFullYear() - 13;
    },
    same: (a, b) => {
      const pa = dateParts(a);
      const pb = dateParts(b);
      if (!pa || !pb || pa[0] !== pb[0]) return false;
      if (pa[1] > 0 && pb[1] > 0 && pa[1] !== pb[1]) return false;
      return !(pa[1] > 0 && pb[1] > 0 && pa[2] > 0 && pb[2] > 0 && pa[2] !== pb[2]);
    },
    better: (a, b) => knownParts(b) - knownParts(a), // the more complete date
  };
}

/** Can these two birth dates be the same person's (a year-only date fits any full date of that year)? */
export function birthDatesAgree(a: string, b: string): boolean {
  return birthDateRules().same(a, b);
}

/* ------------------------------ numbers ------------------------------ */

/** Heights in centimetres: within 2 cm is the same height; below 140 or above 230 is not a footballer's. */
export const heightRules: Rules<number> = {
  order: ["pack", "wikidata", "wikipedia", "earlier"],
  plausible: (cm) => Number.isFinite(cm) && cm >= 140 && cm <= 230,
  same: (a, b) => Math.abs(a - b) <= 2,
};

export const shirtNumberRules: Rules<number> = {
  order: ["wikidata", "wikipedia", "earlier"],
  plausible: (n) => Number.isInteger(n) && n >= 1 && n <= 99,
  same: (a, b) => a === b,
};

/* ------------------------------ position ------------------------------ */

const GENERIC_POSITIONS = new Set(["مهاجم", "مدافع", "لاعب وسط"]);
const isGeneric = (name: string) => GENERIC_POSITIONS.has(name.trim());

/**
 * Positions in Arabic. Two names agree when they are in the same line of the team; the more specific one
 * ("جناح أيمن") is the one to show over the general one ("مهاجم").
 */
export const positionRules: Rules<string> = {
  order: ["pack", "wikipedia", "wikidata", "earlier"],
  plausible: (name) => positionClass(name) !== null,
  same: (a, b) => positionClass(a) === positionClass(b),
  better: (a, b) => Number(isGeneric(a)) - Number(isGeneric(b)),
};

/** The positions of the winning group, specific ones first, at most three. */
export function positionList(verdict: Verdict<string>): string[] {
  return unique(verdict.members.map((name) => name.trim()))
    .sort((a, b) => Number(isGeneric(a)) - Number(isGeneric(b)))
    .slice(0, 3);
}

/* ------------------------------ clubs ------------------------------ */

export interface ClubRef {
  ar: string | null;
  en: string | null;
  /** Title of the club's English Wikipedia article: the same for Wikidata's sitelink and for the infobox's link. */
  article: string | null;
}

/** Words that decorate a club name without telling clubs apart ("F.C.", "Club", "de"). */
const CLUB_NOISE = new Set([
  "fc",
  "cf",
  "ac",
  "as",
  "sc",
  "afc",
  "cd",
  "ud",
  "sv",
  "fk",
  "sk",
  "bk",
  "club",
  "clube",
  "football",
  "futbol",
  "calcio",
  "de",
  "the",
]);

export function clubKey(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((token) => token.length > 1 && !CLUB_NOISE.has(token))
    .join(" ");
}

const arabicClubKey = (text: string | null | undefined) =>
  text
    ? normAr(text)
        .split(" ")
        .filter((token) => token && token !== "نادي" && token !== "فريق")
        .join(" ")
    : "";

const latinKeys = (club: ClubRef) => [clubKey(club.article), clubKey(club.en)].filter(Boolean);

/** The same club: the same English article or name (ignoring "F.C."), or the same Arabic name. */
export function sameClub(a: ClubRef, b: ClubRef): boolean {
  const la = latinKeys(a);
  const lb = latinKeys(b);
  if (la.some((key) => lb.includes(key))) return true;
  const ka = arabicClubKey(a.ar);
  return ka !== "" && ka === arabicClubKey(b.ar);
}

/** Two club claims can be compared only when they share a script: an Arabic-only name says nothing about an English-only one. */
export function comparableClubs(a: ClubRef, b: ClubRef): boolean {
  return (
    (latinKeys(a).length > 0 && latinKeys(b).length > 0) ||
    (arabicClubKey(a.ar) !== "" && arabicClubKey(b.ar) !== "")
  );
}

export const clubRules: Rules<ClubRef> = {
  order: ["wikidata", "wikipedia", "pack", "earlier"],
  plausible: (club) => Boolean(club.ar || club.en || club.article),
  same: sameClub,
  comparable: comparableClubs,
  better: (a, b) => Number(Boolean(b.ar)) - Number(Boolean(a.ar)), // an Arabic name is better to show
};

/* ------------------------------ confidence ------------------------------ */

/** How many comparisons really happened, and how many ended in agreement. */
export function tally(verdicts: readonly Verdict<unknown>[]): { checked: number; agreed: number } {
  const checked = verdicts.filter((verdict) => verdict.compared);
  return { checked: checked.length, agreed: checked.filter((verdict) => verdict.agreed).length };
}

/**
 * Confidence from what was actually found, between 0.30 and 0.97: a floor for having trusted sources at all,
 * plus credit for how complete the profile is and for how often independent sources agreed. A profile
 * that only one source could vouch for gets a middling agreement credit rather than a perfect one.
 */
export function confidenceOf(input: { coverage: number; checked: number; agreed: number }): number {
  const coverage = Math.min(1, Math.max(0, input.coverage));
  const agreement = input.checked > 0 ? input.agreed / input.checked : 0.4;
  const value = 0.45 + 0.25 * coverage + 0.27 * agreement;
  return Math.round(Math.min(0.97, Math.max(0.3, value)) * 100) / 100;
}
