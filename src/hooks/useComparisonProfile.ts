import { useQuery } from "@tanstack/react-query";
import { getPlayerProfile } from "@/lib/football.functions";
import type { PlayerSeed } from "@/lib/football/types";

/**
 * The same profile request, and the same cache key, as the player screen: a player opened from the
 * bubbles is already cached here, and one fetched for a comparison opens instantly later.
 */
export function useComparisonProfile(seed: PlayerSeed | null) {
  return useQuery({
    queryKey: ["profile", seed?.id],
    enabled: seed !== null,
    staleTime: 10 * 60 * 1000,
    retry: 0,
    queryFn: () => {
      if (!seed) throw new Error("No selected player");
      return getPlayerProfile({
        data: {
          latinName: seed.latinName,
          displayName: seed.displayName,
          ...(seed.qid ? { qid: seed.qid } : {}),
          ...(seed.role ? { role: seed.role } : {}),
          refresh: false,
        },
      });
    },
  });
}
