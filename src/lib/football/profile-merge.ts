/**
 * Brings every source together into the fields of a profile.
 *
 * The facts come from up to four places: the built-in pack, Wikidata, the infobox of the English
 * Wikipedia article, and the profile saved earlier. For each fact the sources are compared (see
 * `reconcile.ts`), the most probable value is kept, and what agreed or clashed is counted so the
 * confidence is earned. Where the old rule "pack, then Wikidata, then earlier" already gave a sensible
 * answer it is kept, so a profile built without the infobox is the same as before. The infobox mostly
 * fills gaps (a missing height, a year-only birth date, appearances for each club) and cross-checks.
 *
 * Pure: it receives the downloaded data and returns plain values.
 */
import { parseHeightCm, seniorNational, type InfoboxFacts, type InfoboxRow } from "./infobox";
import type { PackPlayer } from "./player-pack";
import { positionNames } from "./positions";
import {
  birthDateRules,
  clubKey,
  clubRules,
  confidenceOf,
  decide,
  decideCounter,
  heightRules,
  positionList,
  positionRules,
  sameClub,
  shirtNumberRules,
  tally,
  type Claim,
  type ClubRef,
} from "./reconcile";
import type { CareerStep, NationalTeamRecord, PlayerProfile, SocialLink } from "./types";
import type { WikidataFacts } from "./wikidata-facts.server";

export interface MergeInput {
  facts: WikidataFacts | null;
  /** The built-in pack, already checked to be the same person. */
  pack: PackPlayer | null;
  previous: PlayerProfile | null | undefined;
  infobox: InfoboxFacts | null;
  coach: boolean;
  now?: Date;
}

export interface Merged {
  fullName: string | null;
  birthDate: string | null;
  height: string | null;
  weight: string | null;
  position: string | null;
  positions: string[];
  /** The live club: the usual order (Wikidata, earlier answer, the pack's open stint) with the infobox as the last resort. */
  club: string | null;
  shirtNumber: string | null;
  nicknames: string[];
  birthPlace: string | null;
  league: string | null;
  socials: SocialLink[];
  /** Null means "no better career than the caller's own order of precedence". */
  career: CareerStep[] | null;
  nationalTeam: NationalTeamRecord | null;
  verification: { checked: number; agreed: number };
  confidence: number;
  /** The infobox contributed or confirmed something, so it belongs in the list of sources. */
  usedInfobox: boolean;
}

const startYear = (step: Pick<CareerStep, "from" | "period">): number | null => {
  const m = /^(\d{4})/.exec(step.from ?? step.period);
  return m ? Number(m[1]) : null;
};

/**
 * Fills a club's missing appearances and goals from the infobox rows that are the same club and began within a
 * year of it. A finished stay keeps Wikidata's numbers; an unfinished one takes the larger, which is the fresher.
 */
export function mergeCareer(
  career: readonly CareerStep[],
  rows: readonly InfoboxRow[],
): CareerStep[] {
  const used = new Set<number>();
  return career.map((step) => {
    const me: ClubRef = { ar: step.club, en: step.en ?? null, article: step.article ?? null };
    const from = startYear(step);
    let best = -1;
    let bestGap = Infinity;
    rows.forEach((row, index) => {
      if (used.has(index) || !sameClub(me, { ar: null, en: row.name, article: row.article }))
        return;
      const gap = from !== null && row.from !== null ? Math.abs(row.from - from) : 1;
      if (gap <= 1 && gap < bestGap) {
        best = index;
        bestGap = gap;
      }
    });
    const row = rows[best];
    if (!row) return step;
    used.add(best);
    const open = !step.to && /–\s*$/.test(step.period);
    const pick = (own: number | null | undefined, theirs: number | null) =>
      typeof own === "number" ? (open && theirs !== null ? Math.max(own, theirs) : own) : theirs;
    return { ...step, matches: pick(step.matches, row.caps), goals: pick(step.goals, row.goals) };
  });
}

/** A career for a player Wikidata knows no clubs of: the infobox rows, with loans marked the way the pack marks them. */
export function careerFromInfobox(rows: readonly InfoboxRow[]): CareerStep[] {
  return rows.map((row) => ({
    period: `${row.from ?? ""}–${row.open ? "" : (row.to ?? "")}`,
    club: row.loan ? `${row.name} (إعارة)` : row.name,
    note: null,
    from: row.from !== null ? `${row.from}-00-00` : null,
    to: row.to !== null && !row.open ? `${row.to}-00-00` : null,
    matches: row.caps,
    goals: row.goals,
    logo: null,
    en: row.name,
    article: row.article,
  }));
}

const shirt = (text: string | null | undefined): number | null =>
  text !== null && text !== undefined && /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : null;

export function mergeProfile(input: MergeInput): Merged {
  const { facts, pack, previous, coach } = input;
  const now = input.now ?? new Date();
  // The infobox describes the playing career: it says nothing reliable about a coach.
  const wiki = coach ? null : input.infobox;
  const extras = facts?.extras;
  let usedInfobox = false;

  /* birth date: the more complete of the dates that agree */
  const dateVerdict = decide<string>(
    [
      { source: "wikidata", value: facts?.birthDate },
      { source: "pack", value: pack?.birthDate },
      { source: "wikipedia", value: wiki?.birthDate },
      { source: "earlier", value: previous?.birthDate },
    ],
    birthDateRules(now),
  );
  const birthDate =
    dateVerdict.value ?? facts?.birthDate ?? pack?.birthDate ?? previous?.birthDate ?? null;
  if (wiki?.birthDate && dateVerdict.support.includes("wikipedia")) usedInfobox = true;

  /* height */
  const heightVerdict = decide<number>(
    [
      { source: "pack", value: parseHeightCm(pack?.height) },
      { source: "wikidata", value: parseHeightCm(facts?.height) },
      { source: "wikipedia", value: wiki?.heightCm },
      { source: "earlier", value: parseHeightCm(previous?.height) },
    ],
    heightRules,
  );
  const height =
    heightVerdict.value !== null
      ? `${heightVerdict.value} سم`
      : (pack?.height ?? facts?.height ?? previous?.height ?? null);
  if (heightVerdict.support.includes("wikipedia")) usedInfobox = true;

  /* position: agree by line of the team, show the most specific name */
  const positionClaims: Claim<string>[] = [
    ...positionNames(pack?.position).map((value) => ({ source: "pack" as const, value })),
    ...positionNames(wiki?.position).map((value) => ({ source: "wikipedia" as const, value })),
    ...[facts?.position, ...(extras?.positions ?? [])]
      .flatMap((text) => positionNames(text))
      .map((value) => ({ source: "wikidata" as const, value })),
    ...positionNames(previous?.position).map((value) => ({ source: "earlier" as const, value })),
  ];
  const positionVerdict = decide<string>(positionClaims, positionRules);
  // The pack's own wording is curated ("مهاجم / جناح أيمن"): keep it whenever it is on the winning side.
  const position =
    pack?.position && positionVerdict.support.includes("pack")
      ? pack.position
      : (positionVerdict.value ?? pack?.position ?? facts?.position ?? previous?.position ?? null);
  const positions = positionList(positionVerdict);
  if (wiki?.position && positionVerdict.support.includes("wikipedia")) usedInfobox = true;

  /* club: the usual order stands; the infobox compares, and fills the gap only where Wikidata knows no career at all */
  const wikidataClub: ClubRef | null = facts?.club
    ? { ar: facts.club, en: facts.clubEn ?? null, article: facts.clubArticle ?? null }
    : null;
  const infoboxClub: ClubRef | null = wiki?.currentClub
    ? { ar: null, en: wiki.currentClub.name, article: wiki.currentClub.article }
    : null;
  const packOpenClub =
    [...(pack?.career ?? [])].reverse().find((step) => /–\s*$/.test(step.period))?.club ?? null;
  const clubVerdict = decide<ClubRef>(
    [
      { source: "wikidata", value: wikidataClub },
      { source: "wikipedia", value: infoboxClub },
      {
        source: "pack",
        value: packOpenClub ? { ar: packOpenClub, en: null, article: null } : null,
      },
    ],
    clubRules,
  );
  const gapFill = (facts?.career.length ?? 0) === 0 ? (wiki?.currentClub?.name ?? null) : null;
  const club = facts?.club ?? previous?.club ?? packOpenClub ?? gapFill ?? null;
  if (infoboxClub && wikidataClub && clubVerdict.support.includes("wikipedia")) usedInfobox = true;
  if (club !== null && club === gapFill) usedInfobox = true;

  /* shirt number: the infobox's number belongs to the infobox's club, so it counts only for that same club */
  const sameClubNow =
    infoboxClub !== null &&
    (wikidataClub ? sameClub(wikidataClub, infoboxClub) : club !== null && club === gapFill);
  const shirtVerdict = decide<number>(
    [
      { source: "wikidata", value: shirt(facts?.shirtNumber) },
      { source: "wikipedia", value: sameClubNow ? wiki?.shirtNumber : null },
      { source: "earlier", value: shirt(previous?.shirtNumber) },
    ],
    shirtNumberRules,
  );
  const shirtNumber =
    shirtVerdict.value !== null
      ? String(shirtVerdict.value)
      : (facts?.shirtNumber ?? previous?.shirtNumber ?? null);
  if (shirtVerdict.support.includes("wikipedia")) usedInfobox = true;

  /* career: Wikidata's clubs, with the infobox's appearances where Wikidata has none */
  let career: CareerStep[] | null = null;
  if (facts?.career.length) {
    career = wiki ? mergeCareer(facts.career, wiki.clubs) : null;
    if (
      career &&
      career.some(
        (step, index) =>
          step.matches !== facts.career[index]?.matches ||
          step.goals !== facts.career[index]?.goals,
      )
    )
      usedInfobox = true;
  } else if (wiki?.clubs.length && !pack?.career.length && !previous?.career.length) {
    career = careerFromInfobox(wiki.clubs);
    usedInfobox = true;
  }

  /* national team: a count only grows, so the larger of two sources is the fresher */
  const row = wiki ? seniorNational(wiki) : null;
  const capsVerdict = decideCounter(
    [
      { source: "wikidata", value: facts?.nationalTeam?.matches },
      { source: "wikipedia", value: row?.caps },
    ],
    (n) => n >= 0 && n <= 400,
  );
  const goalsVerdict = decideCounter(
    [
      { source: "wikidata", value: facts?.nationalTeam?.goals },
      { source: "wikipedia", value: row?.goals },
    ],
    (n) => n >= 0 && n <= 250,
  );
  let nationalTeam: NationalTeamRecord | null = facts?.nationalTeam ?? null;
  if (nationalTeam && row) {
    const next = {
      ...nationalTeam,
      matches: capsVerdict.value ?? nationalTeam.matches,
      goals: goalsVerdict.value ?? nationalTeam.goals,
    };
    if (
      next.matches !== nationalTeam.matches ||
      next.goals !== nationalTeam.goals ||
      capsVerdict.compared ||
      goalsVerdict.compared
    )
      usedInfobox = true;
    nationalTeam = next;
  } else if (
    !nationalTeam &&
    row &&
    (row.caps !== null || row.goals !== null) &&
    facts?.nationality &&
    facts.nationalityEn &&
    clubKey(row.name) === clubKey(facts.nationalityEn)
  ) {
    nationalTeam = {
      name: `منتخب ${facts.nationality}`,
      matches: row.caps,
      goals: row.goals,
      period: `${row.from ?? ""}–${row.open ? "" : (row.to ?? "")}`,
    };
    usedInfobox = true;
  }

  /* the rest comes from one place each */
  const nicknames = (
    extras?.nicknames.length
      ? extras.nicknames
      : wiki?.nicknames.length
        ? wiki.nicknames
        : (previous?.nicknames ?? [])
  ).slice(0, 3);
  if (!extras?.nicknames.length && wiki?.nicknames.length) usedInfobox = true;
  const birthPlace = extras?.birthPlace ?? wiki?.birthPlace ?? previous?.birthPlace ?? null;
  if (!extras?.birthPlace && wiki?.birthPlace) usedInfobox = true;
  const fullName =
    pack?.fullName ?? extras?.birthName ?? wiki?.fullName ?? previous?.fullName ?? null;
  if (!pack?.fullName && !extras?.birthName && wiki?.fullName) usedInfobox = true;
  const weight = extras?.weightKg ? `${extras.weightKg} كغ` : (previous?.weight ?? null);

  /* confidence is earned: how complete the profile is, and how often independent sources agreed */
  const verdicts = [
    dateVerdict,
    heightVerdict,
    positionVerdict,
    clubVerdict,
    shirtVerdict,
    capsVerdict,
    goalsVerdict,
  ];
  const verification = tally(verdicts);
  const nationality = pack?.nationality ?? facts?.nationality ?? previous?.nationality ?? null;
  // An empty list is "nothing", not "something to stop at": the first career that has stays are what counts.
  const hasCareer = [career, facts?.career, pack?.career, previous?.career].some(
    (steps) => (steps?.length ?? 0) > 0,
  );
  const filled = [birthDate, nationality, position, height, hasCareer ? "career" : null];
  const coverage = filled.filter((value) => value !== null && value !== "").length / filled.length;
  const confidence =
    facts || pack ? confidenceOf({ coverage, ...verification }) : (previous?.confidence ?? 0.4);

  return {
    fullName,
    birthDate,
    height,
    weight,
    position,
    positions,
    club,
    shirtNumber,
    nicknames,
    birthPlace,
    league: facts ? (extras?.league ?? null) : (previous?.league ?? null),
    socials: extras?.socials ?? previous?.socials ?? [],
    career,
    nationalTeam,
    verification,
    confidence,
    usedInfobox,
  };
}
