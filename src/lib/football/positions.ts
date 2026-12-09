/**
 * Football positions in any wording: which line of the team (Arabic or English, "Right winger",
 * "جناح أيمن", "defensive midfielder") and the Arabic name of an English position. Pure, so the
 * comparison between sources ("do they agree on his position?") is unit-tested.
 */
import { normAr } from "./query-classify";

export type PositionClass = "goalkeeper" | "defender" | "midfielder" | "forward";

/** The line of the team a position belongs to, or null when the words say nothing about it. */
export function positionClass(text: string | null | undefined): PositionClass | null {
  if (!text) return null;
  const folded = normAr(text);
  if (/حارس|goalkeeper|goalie|keeper/.test(folded)) return "goalkeeper";
  // "defensive midfielder" and "attacking midfielder" are midfielders: check this line first.
  if (/وسط|midfield|playmaker/.test(folded)) return "midfielder";
  if (/مدافع|ظهير|دفاع|defen|\bback\b|sweeper|libero/.test(folded)) return "defender";
  if (/مهاجم|جناح|هداف|forward|striker|winger|attack/.test(folded)) return "forward";
  return null;
}

/** English wording → Arabic name, most specific first. */
const ENGLISH_TO_ARABIC: readonly (readonly [RegExp, string])[] = [
  [/goalkeeper|goalie/i, "حارس مرمى"],
  [/centre[- ]?back|center[- ]?back|central defender/i, "قلب دفاع"],
  [/right[- ]?back/i, "ظهير أيمن"],
  [/left[- ]?back/i, "ظهير أيسر"],
  [/wing[- ]?back/i, "ظهير جناح"],
  [/full[- ]?back/i, "ظهير"],
  [/sweeper|libero/i, "مدافع حر"],
  [/defensive midfielder|holding midfielder|anchor/i, "لاعب وسط مدافع"],
  [/attacking midfielder|playmaker/i, "لاعب وسط مهاجم"],
  [/midfield/i, "لاعب وسط"],
  [/right[- ]?wing(?:er)?/i, "جناح أيمن"],
  [/left[- ]?wing(?:er)?/i, "جناح أيسر"],
  [/wing(?:er)?\b|wide forward/i, "جناح"],
  [/second striker|supporting striker|shadow striker|false (?:9|nine)/i, "مهاجم ثانٍ"],
  [/centre[- ]?forward|center[- ]?forward|striker/i, "مهاجم صريح"],
  [/forward|attacker/i, "مهاجم"],
  [/defender/i, "مدافع"],
];

/** Arabic name of one English position ("Right winger" → "جناح أيمن"), or null when unknown. */
export function arabicPosition(english: string | null | undefined): string | null {
  if (!english) return null;
  for (const [pattern, arabic] of ENGLISH_TO_ARABIC) if (pattern.test(english)) return arabic;
  return null;
}

/** "Right winger, forward" → ["جناح أيمن", "مهاجم"]: every position that can be named, without repeats. */
export function arabicPositions(english: string | null | undefined): string[] {
  if (!english) return [];
  const names = english
    .split(/[,;/]|\band\b|\bor\b/i)
    .map((part) => arabicPosition(part))
    .filter((name): name is string => name !== null);
  return [...new Set(names)];
}

/**
 * Every position named in a text that may be Arabic or English, as Arabic names, without repeats:
 * "مهاجم / جناح أيمن" → ["مهاجم", "جناح أيمن"], "Right winger, forward" → ["جناح أيمن", "مهاجم"].
 */
export function positionNames(text: string | null | undefined): string[] {
  if (!text) return [];
  const names = text
    .split(/[,;/،؛]|\band\b|\bor\b/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (/[؀-ۿ]/.test(part) ? part : arabicPosition(part)))
    .filter((name): name is string => name !== null && name !== "");
  return [...new Set(names)];
}
