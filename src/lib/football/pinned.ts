import type { PlayerSeed } from "./types";

/** Players the visitor pinned: they stay in the bubble field on this device and are never swapped out. */
const KEY = "fb:pinned";
/** Capacity is 11 bubbles; keeping at most 6 pinned leaves room for new faces to appear. */
export const MAX_PINS = 6;

function isSeed(value: unknown): value is PlayerSeed {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v["id"] === "string" && typeof v["latinName"] === "string" && typeof v["displayName"] === "string";
}

export function readPins(): PlayerSeed[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isSeed).slice(0, MAX_PINS) : [];
  } catch {
    return [];
  }
}

export function writePins(pins: PlayerSeed[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pins.slice(0, MAX_PINS)));
  } catch {
    /* storage unavailable — pins last for this visit only */
  }
}

export type PinResult = { pins: PlayerSeed[]; changed: "pinned" | "unpinned" | "full" };

/** Pin when absent, unpin when present; refuses once MAX_PINS is reached. */
export function togglePin(pins: PlayerSeed[], seed: PlayerSeed): PinResult {
  if (pins.some((p) => p.id === seed.id)) {
    return { pins: pins.filter((p) => p.id !== seed.id), changed: "unpinned" };
  }
  if (pins.length >= MAX_PINS) return { pins, changed: "full" };
  return { pins: [...pins, seed], changed: "pinned" };
}

/**
 * Builds the visible bubbles: pinned players first, then fresh ones of the same role
 * (so 9 players + keeper + coach stays balanced). Returns what stays in reserve too.
 */
export function mergePinned(
  pins: PlayerSeed[],
  seeds: PlayerSeed[],
  capacity: number,
): { visible: PlayerSeed[]; pool: PlayerSeed[] } {
  const pinIds = new Set(pins.map((p) => p.id));
  const rest = seeds.filter((s) => !pinIds.has(s.id));
  for (const pin of pins) {
    const i = rest.findIndex((s) => s.role === pin.role);
    if (i >= 0) rest.splice(i, 1);
  }
  const all = [...pins.slice(0, capacity), ...rest];
  return { visible: all.slice(0, capacity), pool: all.slice(capacity) };
}
