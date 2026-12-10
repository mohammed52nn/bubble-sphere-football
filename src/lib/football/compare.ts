import { seedFromShare, type ShareParams } from "./share";
import { yearsLabel } from "./profile-view";
import type { CareerStep, PlayerProfile, PlayerSeed } from "./types";

/**
 * Head-to-head comparison. Pure logic, client-safe.
 *
 * Fairness rules (every one is enforced here, not in the screens):
 *  - only numbers that exist in the profile data are used; a missing number hides the row, it is never a zero;
 *  - club totals are used only when EVERY club of that player's career has the number (a partial sum under-counts);
 *  - goal figures are compared only between two players of the same known position group (never a keeper);
 *  - nothing is added into one "overall score": the summary lists where each side leads, nothing more.
 */

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Same slug the server uses for `exclude`, so a client list of shown players can be sent back as-is. */
export function latinSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------------------------------
// Who is who
// ---------------------------------------------------------------------------------------------------

export type PlayerRef = Pick<PlayerSeed, "id" | "qid" | "latinName">;

/** True when both refs are the same person. Two different Wikidata items are never the same, whatever their names. */
export function isSamePlayer(a: PlayerRef, b: PlayerRef): boolean {
  if (a.qid && b.qid) return a.qid === b.qid;
  return a.id === b.id || fold(a.latinName) === fold(b.latinName);
}

export function isCoachSeed(seed: Pick<PlayerSeed, "role" | "position">): boolean {
  return seed.role === "coach" || /مدرب|coach|manager/i.test(seed.position ?? "");
}

export type PositionGroup = "keeper" | "defender" | "midfielder" | "attacker" | "unknown";

export const GROUP_LABEL: Record<PositionGroup, string> = {
  keeper: "حارس مرمى",
  defender: "مدافع",
  midfielder: "لاعب وسط",
  attacker: "مهاجم",
  unknown: "غير محدد",
};

const KEEPER = /حارس|goalkeeper|keeper/i;
const MIDFIELD = /وسط|ارتكاز|صانع|midfield|playmaker/i;
const DEFENCE = /مدافع|ظهير|قلب دفاع|دفاع|defender|back\b|centre-back|center-back/i;
const ATTACK = /مهاجم|جناح|رأس حربة|هداف|forward|striker|winger|wing\b/i;

/** "وسط دفاعي" is a midfielder, "ظهير جناح" a defender: the order of the tests matters. */
export function positionGroup(position: string | null | undefined): PositionGroup {
  const text = (position ?? "").trim();
  if (!text) return "unknown";
  if (KEEPER.test(text)) return "keeper";
  if (MIDFIELD.test(text)) return "midfielder";
  if (DEFENCE.test(text)) return "defender";
  if (ATTACK.test(text)) return "attacker";
  return "unknown";
}

// ---------------------------------------------------------------------------------------------------
// Career numbers
// ---------------------------------------------------------------------------------------------------

/** Club totals, each only when every club of the career carries that number. */
export function careerTotals(career: readonly CareerStep[]): {
  matches: number | null;
  goals: number | null;
} {
  const clubs = career.filter((step) => step.club);
  if (clubs.length === 0) return { matches: null, goals: null };
  const total = (pick: (step: CareerStep) => number | null | undefined): number | null => {
    let sum = 0;
    for (const step of clubs) {
      const value = pick(step);
      if (typeof value !== "number") return null;
      sum += value;
    }
    return sum;
  };
  return { matches: total((s) => s.matches), goals: total((s) => s.goals) };
}

const yearOf = (value: string | null | undefined): number | null => {
  const match = /^(\d{4})/.exec(value ?? "");
  return match?.[1] ? Number(match[1]) : null;
};

const endYearOf = (step: CareerStep): number | null => {
  const direct = yearOf(step.to);
  if (direct !== null) return direct;
  const match = /[–-]\s*(\d{4})\s*$/.exec(step.period);
  return match?.[1] ? Number(match[1]) : null;
};

/** First recorded club year until today (or the last season of a retired / deceased player). */
export function careerSpan(
  input: {
    career: readonly CareerStep[];
    status?: PlayerProfile["status"] | undefined;
    lastYear?: number | null | undefined;
  },
  now: Date = new Date(),
): { from: number; to: number; years: number } | null {
  const starts = input.career
    .map((step) => yearOf(step.from) ?? yearOf(step.period))
    .filter((year): year is number => year !== null);
  if (starts.length === 0) return null;
  const from = Math.min(...starts);
  let to: number | null;
  if (!input.status || input.status === "active") {
    to = now.getFullYear();
  } else {
    const ends = input.career.map(endYearOf).filter((year): year is number => year !== null);
    to = input.lastYear ?? (ends.length ? Math.max(...ends) : null);
  }
  if (to === null || to < from) return null;
  return { from, to, years: to - from };
}

// ---------------------------------------------------------------------------------------------------
// The comparison
// ---------------------------------------------------------------------------------------------------

/** Within this relative gap two numbers count as "close", not as a lead. */
export const CLOSE_RATIO = 0.08;
/** A per-match rate over a tiny sample says nothing. */
export const MIN_CLUB_MATCHES_FOR_RATE = 20;
export const MIN_CAPS_FOR_RATE = 10;

export const BASIS_NOTE =
  "الأرقام تخص المسيرة كاملة كما سجّلتها ويكي بيانات (وقد تقتصر على الدوري)، وليست لموسم أو بطولة بعينها.";

/** A standing caution on top of the comparison screen while the feature is still being finished. */
export const UPDATE_NOTICE = {
  title: "المقارنات قيد التحديث",
  body: "لم تكتمل بعد، وقد تحتوي على أخطاء أو معلومات ناقصة.",
} as const;

export type MetricId =
  | "club_matches"
  | "club_goals"
  | "club_gpm"
  | "nt_caps"
  | "nt_goals"
  | "nt_gpm";

export interface VersusMetric {
  id: MetricId;
  label: string;
  /** Short name for the radar axis. */
  short: string;
  /** Where the number comes from, in one line. */
  basis: string;
  a: number;
  b: number;
  decimals: 0 | 2;
  leader: "a" | "b" | "tie";
  /** Each side as a share of the higher of the two (the leader is 1). */
  ratioA: number;
  ratioB: number;
  relDiff: number;
}

export interface HiddenMetric {
  label: string;
  reason: string;
}

export interface InfoRow {
  id: string;
  label: string;
  a: string | null;
  b: string | null;
}

export interface RadarAxis {
  id: MetricId;
  label: string;
  a: number;
  b: number;
  ratioA: number;
  ratioB: number;
  decimals: 0 | 2;
}

export interface CompareInput {
  /** Arabic display name. */
  name: string;
  profile: PlayerProfile;
}

export interface Comparison {
  groupA: PositionGroup;
  groupB: PositionGroup;
  goalsComparable: boolean;
  versus: VersusMetric[];
  hidden: HiddenMetric[];
  info: InfoRow[];
  radar: RadarAxis[] | null;
  notices: string[];
  summary: string[];
  /** Fewer than two comparable numbers: the screen says the comparison is limited. */
  limited: boolean;
}

export function formatMetric(value: number, decimals: 0 | 2): string {
  return decimals === 2 ? value.toFixed(2) : Math.round(value).toLocaleString("en-US");
}

const list = (items: readonly string[]): string =>
  items.length <= 1
    ? items.join("")
    : `${items.slice(0, -1).join("، ")} و${items[items.length - 1] ?? ""}`;

function makeVersus(
  def: Pick<VersusMetric, "id" | "label" | "short" | "basis" | "decimals">,
  a: number,
  b: number,
): VersusMetric {
  const max = Math.max(a, b);
  const relDiff = max > 0 ? Math.abs(a - b) / max : 0;
  return {
    ...def,
    a,
    b,
    leader: relDiff <= CLOSE_RATIO ? "tie" : a > b ? "a" : "b",
    ratioA: max > 0 ? a / max : 0,
    ratioB: max > 0 ? b / max : 0,
    relDiff,
  };
}

const rate = (goals: number, matches: number) => Math.round((goals / matches) * 100) / 100;

export function buildComparison(
  a: CompareInput,
  b: CompareInput,
  now: Date = new Date(),
): Comparison {
  const pa = a.profile;
  const pb = b.profile;
  const groupA = positionGroup(pa.position);
  const groupB = positionGroup(pb.position);
  const goalsComparable = groupA !== "unknown" && groupA === groupB && groupA !== "keeper";

  const totalsA = careerTotals(pa.career);
  const totalsB = careerTotals(pb.career);
  const ntA = pa.nationalTeam ?? null;
  const ntB = pb.nationalTeam ?? null;

  const versus: VersusMetric[] = [];
  const hidden: HiddenMetric[] = [];

  /** Why a number is missing, naming only the side(s) that lack it. */
  const missing = (label: string, aMissing: boolean, bMissing: boolean) => {
    const who = aMissing && bMissing ? `${a.name} و${b.name}` : aMissing ? a.name : b.name;
    hidden.push({ label, reason: `غير مسجّل كاملًا في بيانات ${who}` });
  };

  const clubBasis = "مجموع أرقام الأندية في ويكي بيانات";
  if (totalsA.matches !== null && totalsB.matches !== null) {
    versus.push(
      makeVersus(
        {
          id: "club_matches",
          label: "المباريات مع الأندية",
          short: "مباريات الأندية",
          basis: clubBasis,
          decimals: 0,
        },
        totalsA.matches,
        totalsB.matches,
      ),
    );
  } else {
    missing("المباريات مع الأندية", totalsA.matches === null, totalsB.matches === null);
  }

  if (goalsComparable) {
    if (totalsA.goals !== null && totalsB.goals !== null) {
      versus.push(
        makeVersus(
          {
            id: "club_goals",
            label: "الأهداف مع الأندية",
            short: "أهداف الأندية",
            basis: clubBasis,
            decimals: 0,
          },
          totalsA.goals,
          totalsB.goals,
        ),
      );
    } else {
      missing("الأهداف مع الأندية", totalsA.goals === null, totalsB.goals === null);
    }

    if (
      totalsA.matches !== null &&
      totalsB.matches !== null &&
      totalsA.goals !== null &&
      totalsB.goals !== null &&
      totalsA.matches >= MIN_CLUB_MATCHES_FOR_RATE &&
      totalsB.matches >= MIN_CLUB_MATCHES_FOR_RATE
    ) {
      versus.push(
        makeVersus(
          {
            id: "club_gpm",
            label: "معدل الأهداف في المباراة (الأندية)",
            short: "معدل الأهداف (أندية)",
            basis: "الأهداف ÷ المباريات من الأرقام أعلاه",
            decimals: 2,
          },
          rate(totalsA.goals, totalsA.matches),
          rate(totalsB.goals, totalsB.matches),
        ),
      );
    }
  }

  const ntBasis = ntA && ntB ? `المنتخب الأول: ${ntA.name} / ${ntB.name}` : "المنتخب الأول";
  if (ntA?.matches != null && ntB?.matches != null) {
    versus.push(
      makeVersus(
        {
          id: "nt_caps",
          label: "المباريات الدولية",
          short: "مباريات دولية",
          basis: ntBasis,
          decimals: 0,
        },
        ntA.matches,
        ntB.matches,
      ),
    );
  } else {
    missing("المباريات الدولية", ntA?.matches == null, ntB?.matches == null);
  }

  if (goalsComparable) {
    if (ntA?.goals != null && ntB?.goals != null) {
      versus.push(
        makeVersus(
          {
            id: "nt_goals",
            label: "الأهداف الدولية",
            short: "أهداف دولية",
            basis: ntBasis,
            decimals: 0,
          },
          ntA.goals,
          ntB.goals,
        ),
      );
      if (
        ntA.matches != null &&
        ntB.matches != null &&
        ntA.matches >= MIN_CAPS_FOR_RATE &&
        ntB.matches >= MIN_CAPS_FOR_RATE
      ) {
        versus.push(
          makeVersus(
            {
              id: "nt_gpm",
              label: "معدل الأهداف الدولية في المباراة",
              short: "معدل الأهداف (دولي)",
              basis: "الأهداف ÷ المباريات الدولية",
              decimals: 2,
            },
            rate(ntA.goals, ntA.matches),
            rate(ntB.goals, ntB.matches),
          ),
        );
      }
    } else {
      missing("الأهداف الدولية", ntA?.goals == null, ntB?.goals == null);
    }
  }

  // ----- notices (why something is not here) -----
  const notices: string[] = [];
  if (groupA === "unknown" || groupB === "unknown") {
    const names = [
      groupA === "unknown" ? a.name : null,
      groupB === "unknown" ? b.name : null,
    ].filter((n): n is string => n !== null);
    notices.push(`مركز ${list(names)} غير مسجّل في مصادرنا، لذلك لم نقارن الأهداف.`);
  } else if (groupA !== groupB) {
    notices.push(
      `اللاعبان من مركزين مختلفين (${GROUP_LABEL[groupA]} و${GROUP_LABEL[groupB]}) فاكتفينا بالمؤشرات المشتركة، ولم نقارن الأهداف.`,
    );
  } else if (groupA === "keeper") {
    notices.push(
      "حارسان: التصديات والشباك النظيفة غير متوفرة في مصادرنا، فاكتفينا بالمباريات والمعلومات العامة.",
    );
  }

  // ----- general information (no winner, no bars) -----
  const info: InfoRow[] = [];
  const addInfo = (id: string, label: string, av: string | null, bv: string | null) => {
    if (av || bv) info.push({ id, label, a: av, b: bv });
  };
  const ageOf = (p: PlayerProfile) =>
    p.age ? `${p.age} سنة${p.status === "deceased" ? " (عند الوفاة)" : ""}` : null;
  addInfo("age", "العمر", ageOf(pa), ageOf(pb));
  addInfo("height", "الطول", pa.height, pb.height);
  const spanA = careerSpan(pa, now);
  const spanB = careerSpan(pb, now);
  const spanText = (s: ReturnType<typeof careerSpan>) =>
    s ? `${yearsLabel(s.years)} (منذ ${s.from})` : null;
  addInfo("span", "المدة منذ أول نادٍ مسجّل", spanText(spanA), spanText(spanB));
  addInfo("foot", "القدم المفضلة", pa.preferredFoot, pb.preferredFoot);
  addInfo("nationality", "الجنسية", pa.nationality, pb.nationality);

  // ----- radar: only with at least three real, comparable axes -----
  const axes: RadarAxis[] = versus
    .filter((m) => Math.max(m.a, m.b) > 0)
    .map((m) => ({
      id: m.id,
      label: m.short,
      a: m.a,
      b: m.b,
      ratioA: m.ratioA,
      ratioB: m.ratioB,
      decimals: m.decimals,
    }));

  return {
    groupA,
    groupB,
    goalsComparable,
    versus,
    hidden,
    info,
    radar: axes.length >= 3 ? axes : null,
    notices,
    summary: buildSummary(a.name, b.name, versus),
    limited: versus.length < 2,
  };
}

/** "What do the numbers say?" — built only from the metrics shown, never a single winner. */
export function buildSummary(
  nameA: string,
  nameB: string,
  versus: readonly VersusMetric[],
): string[] {
  if (versus.length === 0) {
    return [
      "لا تتوفر أرقام مسجّلة كافية للاعبين معًا لمقارنة عادلة، لذلك اكتفينا بالمعلومات العامة.",
    ];
  }
  const lines: string[] = [];
  const aLead = versus.filter((m) => m.leader === "a");
  const bLead = versus.filter((m) => m.leader === "b");
  const close = versus.filter((m) => m.leader === "tie");

  if (aLead.length) lines.push(`يتفوّق ${nameA} في: ${list(aLead.map((m) => m.label))}.`);
  if (bLead.length) lines.push(`يتفوّق ${nameB} في: ${list(bLead.map((m) => m.label))}.`);
  if (close.length) lines.push(`ويتقاربان في: ${list(close.map((m) => m.label))}.`);

  const decided = [...aLead, ...bLead].sort((x, y) => y.relDiff - x.relDiff)[0];
  if (decided) {
    // Names beside the numbers: "18 مقابل 71" alone would not say whose number is whose.
    lines.push(
      `أكبر فارق في «${decided.label}»: ${nameA} ${formatMetric(decided.a, decided.decimals)} مقابل ${nameB} ${formatMetric(decided.b, decided.decimals)}.`,
    );
  }
  // Matches played show how long and how often someone played, not how well: say so when that is all we have.
  const participationOnly = versus.every((m) => m.id === "club_matches" || m.id === "nt_caps");
  if (participationOnly) {
    lines.push(
      "الأرقام المعروضة تقيس عدد المباريات فقط، أي طول المسيرة وكثرة المشاركة، ولا تقيس جودة الأداء.",
    );
  } else if (aLead.length && !bLead.length && !close.length) {
    lines.push(
      `تميل كل المؤشرات المعروضة إلى ${nameA}، لكن الأرقام وحدها لا تُظهر اختلاف الأدوار والمواسم بينهما.`,
    );
  } else if (bLead.length && !aLead.length && !close.length) {
    lines.push(
      `تميل كل المؤشرات المعروضة إلى ${nameB}، لكن الأرقام وحدها لا تُظهر اختلاف الأدوار والمواسم بينهما.`,
    );
  }
  lines.push("هذه قراءة للأرقام المعروضة فقط، ولا تحسم من الأفضل.");
  return lines;
}

// ---------------------------------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------------------------------

/** Small deterministic generator: suggestions change with the "round" but stay stable between renders. */
export function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Suggestion {
  seed: PlayerSeed;
  reason: string | null;
}

const FAME_WEIGHT: Record<PlayerSeed["fame"], number> = {
  global: 1.2,
  known: 0.8,
  emerging: 0.4,
  unknown: 0,
};

const isKeeperSeed = (seed: PlayerSeed) =>
  seed.role === "keeper" || positionGroup(seed.position) === "keeper";

/**
 * Candidates for a slot. With the other player already chosen, similar players come first
 * (same position, then same country / club); a goalkeeper is never offered against an outfield player
 * unless nothing else is left.
 */
export function buildSuggestions(input: {
  base: PlayerSeed | null;
  pool: readonly PlayerSeed[];
  /** Players already picked (never offered again). */
  exclude?: readonly PlayerSeed[];
  /** Ids shown in earlier rounds: pushed down so "new suggestions" really are new. */
  recent?: ReadonlySet<string>;
  limit?: number;
  random?: () => number;
}): Suggestion[] {
  const { base, pool, exclude = [], recent, limit = 8, random = Math.random } = input;
  const seen = new Set<string>();
  const scored: { suggestion: Suggestion; score: number }[] = [];

  for (const seed of pool) {
    if (isCoachSeed(seed)) continue;
    if (exclude.some((picked) => isSamePlayer(picked, seed))) continue;
    if (base && isSamePlayer(base, seed)) continue;
    const key = seed.qid ?? fold(seed.latinName);
    if (seen.has(key)) continue;
    seen.add(key);

    // A seed made from a share link carries an unknown fame label: treat it as an ordinary candidate.
    let score = (FAME_WEIGHT[seed.fame] ?? 0.4) + random() * 0.9;
    let reason: string | null = null;
    if (recent?.has(seed.id)) score -= 2;

    if (base) {
      const baseKeeper = isKeeperSeed(base);
      const candKeeper = isKeeperSeed(seed);
      if (baseKeeper && candKeeper) {
        score += 4;
        reason = "حارس مرمى مثله";
      } else if (baseKeeper !== candKeeper) {
        score -= 3;
      } else {
        const g1 = positionGroup(base.position);
        const g2 = positionGroup(seed.position);
        if (g1 !== "unknown" && g1 === g2) {
          score += 3;
          reason = "المركز نفسه";
        }
      }
      if (
        base.nationality &&
        seed.nationality &&
        fold(base.nationality) === fold(seed.nationality)
      ) {
        score += 1.5;
        reason ??= "من البلد نفسه";
      }
      if (base.club && seed.club && fold(base.club) === fold(seed.club)) {
        score += 1;
        reason ??= "من النادي نفسه";
      }
    }
    scored.push({ suggestion: { seed, reason }, score });
  }

  return scored
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((entry) => entry.suggestion);
}

// ---------------------------------------------------------------------------------------------------
// Share link  (?a=Latin Name~Q123~الاسم&b=...)
// ---------------------------------------------------------------------------------------------------

export interface CompareParams {
  a?: string;
  b?: string;
}

type SideRef = Pick<PlayerSeed, "latinName" | "displayName" | "qid">;

export function encodeCompareSide(seed: SideRef): string {
  return [seed.latinName, seed.qid ?? "", seed.displayName]
    .map((part) => part.replace(/~/g, " ").trim())
    .join("~");
}

export function decodeCompareSide(value: unknown): ShareParams | null {
  if (typeof value !== "string" || value.length > 220) return null;
  const [latin, qid, arabic] = value.split("~");
  const p = latin?.trim().slice(0, 80);
  if (!p) return null;
  const n = arabic?.trim().slice(0, 80);
  const q = qid && /^Q\d{1,12}$/.test(qid.trim()) ? qid.trim() : undefined;
  return { p, ...(n ? { n } : {}), ...(q ? { q } : {}) };
}

export function parseCompareParams(search: Record<string, unknown>): CompareParams {
  const a = decodeCompareSide(search["a"]) ? String(search["a"]) : undefined;
  const b = decodeCompareSide(search["b"]) ? String(search["b"]) : undefined;
  return { ...(a ? { a } : {}), ...(b ? { b } : {}) };
}

/** Both players from a shared link, or null when either is missing or they are the same person. */
export function compareSeedsFromParams(
  params: CompareParams,
): { a: PlayerSeed; b: PlayerSeed } | null {
  const refA = decodeCompareSide(params.a);
  const refB = decodeCompareSide(params.b);
  const a = refA ? seedFromShare(refA) : null;
  const b = refB ? seedFromShare(refB) : null;
  return a && b && !isSamePlayer(a, b) ? { a, b } : null;
}

export function buildCompareUrl(a: SideRef, b: SideRef, origin: string): string {
  const url = new URL("/", origin);
  url.searchParams.set("a", encodeCompareSide(a));
  url.searchParams.set("b", encodeCompareSide(b));
  return url.toString();
}
