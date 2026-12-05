import type { PlayerSeed } from "./types";

/** Share links look like /?p=Lionel%20Messi&n=ميسي&q=Q615 — opening one shows that player's profile. */
export interface ShareParams {
  p?: string;
  n?: string;
  q?: string;
}

const clean = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

export function parseShareParams(search: Record<string, unknown>): ShareParams {
  const p = clean(search["p"], 80);
  if (!p) return {};
  const n = clean(search["n"], 80);
  const rawQ = clean(search["q"], 16);
  const q = rawQ && /^Q\d+$/.test(rawQ) ? rawQ : undefined;
  return { p, ...(n ? { n } : {}), ...(q ? { q } : {}) };
}

export function buildShareUrl(seed: Pick<PlayerSeed, "latinName" | "displayName" | "qid">, origin: string): string {
  const url = new URL("/", origin);
  url.searchParams.set("p", seed.latinName);
  url.searchParams.set("n", seed.displayName);
  if (seed.qid) url.searchParams.set("q", seed.qid);
  return url.toString();
}

/** Minimal seed for a player opened from a link; the profile fills in everything else. */
export function seedFromShare(params: ShareParams): PlayerSeed | null {
  if (!params.p) return null;
  return {
    id: params.q ? `share-${params.q}` : `share-${params.p.toLowerCase().replace(/\s+/g, "-")}`,
    ...(params.q ? { qid: params.q } : {}),
    displayName: params.n ?? params.p,
    latinName: params.p,
    club: null,
    nationality: null,
    position: null,
    fame: "high" as PlayerSeed["fame"],
    reason: null,
    image: null,
    imageSource: null,
    imageKind: "fallback",
    hasNews: false,
  };
}

/** Native share sheet when the phone has one, otherwise copy the link. Returns what happened. */
export async function sharePlayer(
  seed: Pick<PlayerSeed, "latinName" | "displayName" | "qid">,
): Promise<"shared" | "copied" | "unsupported" | "cancelled"> {
  if (typeof navigator === "undefined" || typeof window === "undefined") return "unsupported";
  const text = `${seed.displayName} — فقاعات كرة القدم`;
  const url = buildShareUrl(seed, window.location.origin);
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: text, text, url });
      return "shared";
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      return "copied";
    }
    return "unsupported";
  } catch {
    return "cancelled";
  }
}
