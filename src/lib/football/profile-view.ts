import type { CareerStep, NationalTeamRecord } from "./types";

/** Pure view logic for the profile page: what to show, derived only from real data. */

export interface StatCard {
  label: string;
  value: string;
  hint?: string;
}

export const isKeeper = (position: string | null | undefined) => /حارس|goalkeeper|keeper/i.test(position ?? "");

/** Where the numbers come from and what they may leave out, so a league-only count is never read as a career total. */
export function statsNote(fromWikipedia: boolean, perClub = false): string {
  const where = fromWikipedia ? "ويكي بيانات وويكيبيديا" : "ويكي بيانات";
  return `الأرقام كما هي مسجّلة في ${where}${perClub ? " لكل نادٍ" : ""}، وقد تقتصر على الدوري.`;
}

/** "تمت مطابقة 5 معلومات بين مصادر مستقلة — الاتفاق: 4 من 5", or null when nothing was compared. */
export function verificationLine(v: { checked: number; agreed: number } | null | undefined): string | null {
  if (!v || !(v.checked > 0)) return null;
  const checked = Math.floor(v.checked);
  const agreed = Math.min(checked, Math.max(0, Math.floor(v.agreed)));
  const items = checked === 1 ? "معلومة واحدة" : checked === 2 ? "معلومتين" : checked <= 10 ? `${checked} معلومات` : `${checked} معلومة`;
  return `تمت مطابقة ${items} بين مصادر مستقلة — الاتفاق: ${agreed} من ${checked}`;
}

const num = (n: number) => String(n);

/**
 * Quick stats come ONLY from numbers recorded in the data. Club totals are added up only when every
 * club in the career has the number: a partial sum would silently under-count.
 */
export function quickStats(input: {
  career: readonly CareerStep[];
  position: string | null | undefined;
  nationalTeam?: NationalTeamRecord | null | undefined;
  /** The Wikipedia infobox contributed numbers, so the note says so. */
  fromWikipedia?: boolean | undefined;
}): { cards: StatCard[]; note: string | null } {
  const cards: StatCard[] = [];
  const keeper = isKeeper(input.position);
  const clubs = input.career.filter((s) => s.club);

  if (clubs.length > 0) {
    if (clubs.every((s) => typeof s.matches === "number"))
      cards.push({ label: "مباريات مع الأندية", value: num(clubs.reduce((sum, s) => sum + (s.matches ?? 0), 0)) });
    if (!keeper && clubs.every((s) => typeof s.goals === "number"))
      cards.push({ label: "أهداف مع الأندية", value: num(clubs.reduce((sum, s) => sum + (s.goals ?? 0), 0)) });
  }
  const nt = input.nationalTeam;
  if (nt) {
    if (nt.matches !== null) cards.push({ label: "مباريات دولية", value: num(nt.matches), hint: nt.name });
    if (!keeper && nt.goals !== null) cards.push({ label: "أهداف دولية", value: num(nt.goals), hint: nt.name });
  }
  return {
    cards,
    note: cards.length ? statsNote(input.fromWikipedia === true) : null,
  };
}

export interface ClubBar {
  club: string;
  matches: number;
  goals: number;
  logo: string | null;
}

/** Per-club bars, only when at least two clubs have real numbers. */
export function clubBars(career: readonly CareerStep[], position: string | null | undefined): ClubBar[] | null {
  if (isKeeper(position)) return null;
  const rows = career
    .filter((s) => s.club && typeof s.matches === "number" && typeof s.goals === "number")
    .map((s) => ({ club: s.club, matches: s.matches as number, goals: s.goals as number, logo: s.logo ?? null }));
  return rows.length >= 2 ? rows : null;
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** "2010-07-01" → "1 يوليو 2010"; "2010-07-00" → "يوليو 2010"; "2010-00-00" → "2010". */
export function formatPartialDate(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  const [, y, mo, d] = m;
  const month = Number(mo);
  if (month < 1 || month > 12) return y ?? null;
  const name = MONTHS[month - 1];
  return Number(d) > 0 ? `${Number(d)} ${name} ${y}` : `${name} ${y}`;
}

export function yearsLabel(years: number): string {
  if (years < 1) return "أقل من سنة";
  if (years === 1) return "سنة";
  if (years === 2) return "سنتان";
  return years <= 10 ? `${years} سنوات` : `${years} سنة`;
}

export interface StepDetails {
  from: string | null;
  to: string | null;
  open: boolean;
  duration: string | null;
  previousClub: string | null;
  nextClub: string | null;
  matches: number | null;
  goals: number | null;
}

export function stepDetails(career: readonly CareerStep[], index: number, now = new Date()): StepDetails | null {
  const step = career[index];
  if (!step) return null;
  const from = formatPartialDate(step.from);
  const to = formatPartialDate(step.to);
  const open = /–\s*$/.test(step.period) && !step.to;
  const y1 = /^(\d{4})/.exec(step.from ?? step.period)?.[1];
  const y2 = /^(\d{4})/.exec(step.to ?? "")?.[1];
  const endYear = y2 ? Number(y2) : open ? now.getFullYear() : null;
  const duration = y1 && endYear !== null && endYear >= Number(y1) ? yearsLabel(endYear - Number(y1)) : null;
  return {
    from,
    to,
    open,
    duration,
    previousClub: career[index - 1]?.club ?? null,
    nextClub: career[index + 1]?.club ?? null,
    matches: typeof step.matches === "number" ? step.matches : null,
    goals: typeof step.goals === "number" ? step.goals : null,
  };
}

export type AchievementGroup = "team" | "individual" | "record" | "other";

const RECORD = /(رقم قياسي|أرقام قياسية|record)/i;
const INDIVIDUAL =
  /(الكرة الذهبية|الكرة الفضية|الكرة البرونزية|الحذاء الذهبي|الحذاء الفضي|القفاز الذهبي|أفضل لاعب|أفضل هداف|أفضل حارس|أفضل لاعب شاب|لاعب العام|لاعب الموسم|لاعب الشهر|هداف|تشكيلة|فريق العام|فريق الموسم|ballon|golden (boot|ball|glove|shoe)|player of the|best (player|goalkeeper|young)|top scorer|team of the|of the year|young player|puskás|puskas|newcomer|mvp|award)/i;
const TEAM = /(كأس|دوري|بطولة|درع|سوبر|كونفدرالية|ميدالية|cup|league|championship|super|shield|trophy|champions|olympic|medal)/i;

export function classifyAchievement(label: string): AchievementGroup {
  if (RECORD.test(label)) return "record";
  if (INDIVIDUAL.test(label)) return "individual";
  if (TEAM.test(label)) return "team";
  return "other";
}

const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ـً-ٟ]/g, "").replace(/\s+/g, " ").trim();

/** Splits achievements into team trophies / individual awards / records, without repeating one twice. */
export function groupAchievements(items: readonly string[]): Record<AchievementGroup, string[]> {
  const out: Record<AchievementGroup, string[]> = { team: [], individual: [], record: [], other: [] };
  const seen = new Set<string>();
  for (const item of items) {
    const key = fold(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out[classifyAchievement(item)].push(item);
  }
  return out;
}
