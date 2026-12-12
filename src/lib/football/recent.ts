import { isSamePlayer } from "./compare";
import type { Fame, PlayerSeed } from "./types";

/**
 * Player profiles opened on this device, newest first: the "Recent" list of the home menu.
 * Per device only (localStorage, like the pins): there is no shared database behind it.
 */
const KEY = "fb:recent";
/** Enough to find "that player I looked at a minute ago"; a longer list would only be a second players hall. */
export const MAX_RECENT = 10;

export interface RecentPlayer {
  /** Everything needed to open the profile again exactly as it was opened. */
  seed: PlayerSeed;
  /** Milliseconds since 1970 of the last time this profile was opened. */
  at: number;
}

const FAMES: readonly Fame[] = ["global", "known", "emerging", "unknown"];

const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/** One stored seed, rebuilt field by field: an entry written by an older version or damaged by hand still opens. */
function readSeed(value: unknown): PlayerSeed | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const id = asText(v["id"]);
  const latinName = asText(v["latinName"]);
  const displayName = asText(v["displayName"]);
  if (!id || !latinName || !displayName) return null;
  const qid = asText(v["qid"]);
  const wikiAr = asText(v["wikiAr"]);
  const wikiEn = asText(v["wikiEn"]);
  const role = v["role"];
  const image = asText(v["image"]);
  const fame = v["fame"] as Fame;
  return {
    id,
    latinName,
    displayName,
    ...(qid ? { qid } : {}),
    ...(wikiAr ? { wikiAr } : {}),
    ...(wikiEn ? { wikiEn } : {}),
    ...(role === "player" || role === "keeper" || role === "coach" ? { role } : {}),
    club: asText(v["club"]),
    nationality: asText(v["nationality"]),
    position: asText(v["position"]),
    fame: FAMES.includes(fame) ? fame : "known",
    reason: asText(v["reason"]),
    image,
    imageSource: asText(v["imageSource"]),
    imageKind: image && v["imageKind"] !== "fallback" ? "photo" : "fallback",
    hasNews: v["hasNews"] === true,
  };
}

/** The stored list: damaged entries dropped, newest first, one entry per person. */
export function readRecent(): RecentPlayer[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    const entries: RecentPlayer[] = [];
    for (const item of raw) {
      const at = (item as { at?: unknown } | null)?.at;
      const seed = readSeed((item as { seed?: unknown } | null)?.seed);
      if (!seed || typeof at !== "number" || !Number.isFinite(at)) continue;
      entries.push({ seed, at });
    }
    entries.sort((a, b) => b.at - a.at);
    const unique: RecentPlayer[] = [];
    for (const entry of entries) {
      if (!unique.some((kept) => isSamePlayer(kept.seed, entry.seed))) unique.push(entry);
    }
    return unique.slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function writeRecent(list: readonly RecentPlayer[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    /* storage unavailable — the list lasts for this visit only */
  }
}

export function clearRecent() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable — nothing was kept anyway */
  }
}

/** The list after opening `seed` at `now`: it goes to the top, an older entry of the same person is replaced. */
export function rememberOpened(
  list: readonly RecentPlayer[],
  seed: PlayerSeed,
  now: number,
): RecentPlayer[] {
  const others = list.filter((entry) => !isSamePlayer(entry.seed, seed));
  return [{ seed, at: now }, ...others].slice(0, MAX_RECENT);
}

/** Arabic count agreement: one and two have their own forms, 3–10 take the plural, 11 and up the singular. */
function counted(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

/** "منذ 5 دقائق": how long ago a profile was opened. A clock set back never shows a negative time. */
export function recentAgo(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `منذ ${counted(minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${counted(hours, "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `منذ ${counted(days, "يوم", "يومين", "أيام", "يومًا")}`;
  return "منذ أكثر من شهر";
}
