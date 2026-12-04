import type { Database } from "@/integrations/supabase/types";
import type { PlayerSeed } from "./types";

export type FavoritePlayer = Database["public"]["Tables"]["favorite_players"]["Row"];
export type FavoritePlayerInsert = Database["public"]["Tables"]["favorite_players"]["Insert"];

/** One stable identity across bubbles, search results, and the players hall. */
export function favoritePlayerKey(latinName: string): string {
  return latinName.trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

export function favoriteRowFor(seed: PlayerSeed, userId: string): FavoritePlayerInsert {
  if (!userId.trim()) throw new Error("A signed-in user is required");
  const latinName = seed.latinName.trim();
  if (!latinName) throw new Error("A player name is required");
  return {
    user_id: userId,
    player_key: favoritePlayerKey(latinName),
    latin_name: latinName,
    display_name: seed.displayName.trim() || latinName,
    qid: seed.qid ?? null,
    image: seed.image ?? null,
  };
}

export function favoriteToSeed(row: FavoritePlayer): PlayerSeed {
  return {
    id: row.player_key,
    qid: row.qid,
    displayName: row.display_name,
    latinName: row.latin_name,
    club: null,
    nationality: null,
    position: null,
    fame: "known",
    reason: null,
    image: row.image,
    imageSource: null,
    imageKind: row.image ? "photo" : "fallback",
    hasNews: false,
  };
}
