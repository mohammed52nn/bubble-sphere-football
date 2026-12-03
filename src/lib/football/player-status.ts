export type PlayerStatus = "active" | "retired" | "deceased";

export interface StatusInput {
  deathDate: string | null;
  birthDate: string | null;
  /** Current club as far as the data says (null when none). */
  club: string | null;
  career: { period: string; club: string }[];
  coach: boolean;
  now?: Date;
}

export interface StatusResult {
  status: PlayerStatus;
  /** Last club he played for, shown for retired and deceased players. */
  lastClub: string | null;
  lastYear: number | null;
}

const year = (text: string | null | undefined) => {
  const m = /\d{4}/.exec(text ?? "");
  return m ? Number(m[0]) : null;
};

/** Whole years between two dates (never negative). */
export function yearsBetween(from: string | null, to: Date): number | null {
  if (!from) return null;
  const start = Date.parse(from);
  if (Number.isNaN(start)) return null;
  return Math.max(0, Math.floor((to.getTime() - start) / (365.25 * 24 * 3600 * 1000)));
}

/**
 * Open data has no "retired" flag, so this is a careful guess:
 * a death date wins; coaches are never called retired (their playing days say nothing);
 * a player counts as retired only when no club is open and his last season is old,
 * or when he is too old to be playing at all.
 */
export function deriveStatus(input: StatusInput): StatusResult {
  const now = input.now ?? new Date();
  const steps = input.career.filter((s) => s.club);
  const last = steps[steps.length - 1] ?? null;
  const ends = steps.map((s) => year(s.period.split("–")[1])).filter((y): y is number => y !== null);
  const lastYear = ends.length ? Math.max(...ends) : null;
  const lastClub = last?.club ?? input.club;

  if (input.deathDate) return { status: "deceased", lastClub, lastYear };
  if (input.coach) return { status: "active", lastClub: null, lastYear: null };

  const age = yearsBetween(input.birthDate, now);
  const thisYear = now.getFullYear();
  const openClub = input.club !== null || steps.some((s) => /–\s*$/.test(s.period));
  const stillTooOld = age !== null && age >= 44;

  if (openClub) return stillTooOld ? { status: "retired", lastClub: input.club ?? lastClub, lastYear } : { status: "active", lastClub: null, lastYear: null };
  const staleSeason = lastYear !== null && (thisYear - lastYear >= 2 || (age !== null && age >= 38 && thisYear - lastYear >= 1));
  const noDataButOld = lastYear === null && age !== null && age >= 38;
  if (staleSeason || noDataButOld) return { status: "retired", lastClub, lastYear };
  return { status: "active", lastClub: null, lastYear: null };
}
