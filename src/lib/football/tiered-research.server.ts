import { z } from "zod";
import { cached, cacheSet } from "./cache.server";
import { normAr } from "./query-classify";
import type { EngineResult } from "./search-engine.server";

export const RESEARCH_DOMAINS = ["wikipedia.org", "fifa.com", "uefa.com", "bbc.com", "bbc.co.uk", "theguardian.com", "skysports.com", "espn.com", "reuters.com", "aljazeera.net", "beinsports.com", "goal.com"];

export function safeResearchUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      RESEARCH_DOMAINS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url : null;
  } catch { return null; }
}

/** Existing keyword filters cannot answer combined constraints or historical questions. */
export function needsDeeperSearch(query: string, result: EngineResult | null): boolean {
  if (!/[\p{L}]/u.test(query) || query.trim().length < 3) return false;
  if (!result?.hits.length) return true;
  return /هداف|كاس العالم|كأس العالم|من هو|الذي|اللي|يلعب|لعب في|انتقل|فاز|حقق|ولد|مواليد|أكبر|اصغر|أصغر|أسرع|افضل|أفضل|top scorer|who |born|plays? (in|for)|won /i.test(query) ||
    /لم نجد/.test(result.interpretation);
}

export async function tieredSearch(query: string, deps: {
  free: (query: string) => Promise<EngineResult | null>;
  ai: (query: string) => Promise<EngineResult | null>;
}): Promise<EngineResult | null> {
  const free = await deps.free(query).catch(() => null);
  if (!needsDeeperSearch(query, free)) return free;
  const key = `ai-search:${normAr(query)}`;
  const deeper = await cached<EngineResult | null>(key, 86400000, async () => {
    const result = await deps.ai(query).catch(() => null);
    // Failed/empty calls are remembered briefly, not for a whole day.
    if (!result?.hits.length) throw new Error("no_verified_ai_answer");
    return result;
  }).catch(() => {
    cacheSet(key, { hits: [], interpretation: "" }, 15 * 60000);
    return null;
  });
  return deeper?.hits.length ? deeper : free;
}

export const aiSearchSchema = z.object({
  players: z.array(z.object({
    latinName: z.string().trim().min(2).max(120),
    displayName: z.string().trim().min(2).max(120),
    reason: z.string().trim().min(3).max(240),
    sourceUrl: z.string().url().max(1000),
    quote: z.string().trim().min(20).max(300),
  })).max(3),
});

export function sourceContainsQuote(text: string, quote: string): boolean {
  const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return normalize(text).includes(normalize(quote));
}

export function needsProfileSummary(hasPack: boolean, bio: string | null, hasEvidence: boolean): boolean {
  return !hasPack && !bio && hasEvidence;
}