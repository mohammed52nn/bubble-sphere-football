import type { EngineResult } from "./search-engine.server";
import { tieredSearch } from "./tiered-research.server";

type Search = (query: string) => Promise<EngineResult | null>;

/**
 * The text search behind `discover`.
 *
 * `freeOnly` is for pickers that search while the person types (the player comparison): they must never
 * reach the AI fallback. It skips `tieredSearch` instead of passing it a do-nothing AI function, because
 * that would leave a "no answer" mark in the AI cache and the same text typed in the main search would
 * then be denied its AI answer for 15 minutes.
 */
export async function searchPlayers(
  query: string,
  deps: { free: Search; ai: Search },
  freeOnly: boolean,
): Promise<EngineResult | null> {
  return freeOnly ? deps.free(query).catch(() => null) : tieredSearch(query, deps);
}
