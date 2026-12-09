/**
 * A short Arabic summary written from the facts of a profile, with no AI and no cost.
 *
 * It states only what the data says: nothing is guessed and nothing is embellished. Grammar follows the
 * player's sex (Wikidata records it) and the number of matches and goals (one, two, three to ten, more).
 * When the facts are too thin to say anything worth reading, it returns null and the caller goes on as before.
 */
import { formatPartialDate } from "./profile-view";

export interface SummaryInput {
  /** Arabic display name. */
  name: string;
  female: boolean;
  status: "active" | "retired" | "deceased";
  nationality: string | null;
  position: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  deathDate: string | null;
  /** Current club (an active player). */
  club: string | null;
  /** Last club (a retired or deceased player). */
  lastClub: string | null;
  league: string | null;
  shirtNumber: string | null;
  nickname: string | null;
  /** Clubs of the career in order, without repeats. */
  clubs: readonly string[];
  national: { name: string; matches: number | null; goals: number | null } | null;
  honours: readonly string[];
}

const ARABIC = /[؀-ۿ]/;

/** "نادي ليفربول"; a name that already says what it is, or is not Arabic, is left alone. */
function clubPhrase(club: string): string {
  if (/^(?:نادي|فريق|منتخب)\s/.test(club) || !ARABIC.test(club)) return club;
  return `نادي ${club}`;
}

/** "عام 1992" for a year alone, "في 15 يونيو 1992" for a date. */
function datePhrase(iso: string | null): string | null {
  const text = formatPartialDate(iso);
  if (!text) return null;
  return /^\d{4}$/.test(text) ? `عام ${text}` : `في ${text}`;
}

/** Arabic number agreement: one and two have their own forms, three to ten take the plural, the rest the singular. */
function counted(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

const matchesPhrase = (n: number) => counted(n, "مباراة واحدة", "مباراتين", "مباريات", "مباراة");
const goalsPhrase = (n: number) => counted(n, "هدفًا واحدًا", "هدفين", "أهداف", "هدفًا");

/** "أ وب وج": the classical Arabic way of joining a list, with "و" before every item and no commas. */
function joined(items: readonly string[]): string {
  return items.join(" و");
}

const sameName = (a: string, b: string) =>
  a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

export function profileSummary(input: SummaryInput): string | null {
  const f = input.female;
  const active = input.status === "active";
  const club = active ? input.club : input.lastClub;
  const facts = [
    input.nationality,
    input.position,
    input.birthDate || input.birthPlace,
    club,
    input.national && (input.national.matches !== null || input.national.goals !== null)
      ? "national"
      : null,
    input.honours.length ? "honours" : null,
  ].filter(Boolean).length;
  // Too little to be worth a paragraph, or nothing about what he plays or where: say nothing rather than pad.
  if (facts < 2 || !(input.nationality || input.position || club)) return null;

  const sentences: string[] = [];

  // 1. Who he is
  let who = `${input.name} ${f ? "لاعبة" : "لاعب"} كرة قدم`;
  if (input.nationality) who += ` من ${input.nationality}`;
  if (input.nickname) who += `، ${f ? "تُلقَّب" : "يُلقَّب"} بـ«${input.nickname}»`;
  if (input.position) {
    const plays = active ? (f ? "تلعب" : "يلعب") : f ? "كانت تلعب" : "كان يلعب";
    who += `، ${plays} في مركز ${input.position}`;
  }
  sentences.push(`${who}.`);

  // 2. Birth (and death)
  const born = datePhrase(input.birthDate);
  if (born || input.birthPlace) {
    let text = f ? "وُلدت" : "وُلد";
    if (born) text += ` ${born}`;
    if (input.birthPlace) text += ` في ${input.birthPlace}`;
    const died = input.status === "deceased" ? datePhrase(input.deathDate) : null;
    if (died) text += `، ${f ? "وتوفيت" : "وتوفي"} ${died}`;
    sentences.push(`${text}.`);
  }

  // 3. Club now, or last club
  if (club) {
    if (active) {
      let text = `${f ? "تلعب" : "يلعب"} حاليًا لصالح ${clubPhrase(club)}`;
      if (input.league) text += ` في ${input.league}`;
      if (input.shirtNumber && /^\d{1,2}$/.test(input.shirtNumber))
        text += ` ${f ? "وترتدي" : "ويرتدي"} القميص رقم ${input.shirtNumber}`;
      sentences.push(`${text}.`);
    } else {
      sentences.push(`كان آخر ${f ? "أنديتها" : "أنديته"} ${clubPhrase(club)}.`);
    }
  }

  // 4. The clubs he passed through (not the one just named)
  const others = input.clubs.filter((name) => !club || !sameName(name, club)).slice(0, 4);
  if (input.clubs.length >= 3 && others.length >= 2) {
    sentences.push(
      `${f ? "مرّت" : "مرّ"} في ${f ? "مسيرتها" : "مسيرته"} بأندية منها ${joined(others)}.`,
    );
  }

  // 5. National team
  const nt = input.national;
  if (nt && (nt.matches !== null || nt.goals !== null)) {
    const played = f ? "خاضت" : "خاض";
    const scored = f ? "سجّلت" : "سجّل";
    let text = "دوليًا، ";
    if (nt.matches !== null && nt.matches > 0) {
      text += `${played} ${matchesPhrase(nt.matches)} مع ${nt.name}`;
      if (nt.goals !== null && nt.goals > 0) text += ` و${scored} ${goalsPhrase(nt.goals)}`;
    } else if (nt.goals !== null && nt.goals > 0) {
      text += `${scored} ${goalsPhrase(nt.goals)} مع ${nt.name}`;
    } else text = "";
    if (text) sentences.push(`${text}.`);
  }

  // 6. Honours
  const honours = input.honours.slice(0, 3);
  if (honours.length)
    sentences.push(`من أبرز ${f ? "إنجازاتها" : "إنجازاته"}: ${honours.join("، ")}.`);

  return sentences.join(" ");
}
