import { useMemo } from "react";
import { useCurrentClubVerification } from "@/hooks/useCurrentClubVerification";
import type { PlayerProfile, PlayerSeed } from "@/lib/football/types";

/**
 * The club the player screen would show: a retired player's last club, a correction the visitor saved
 * on this device, the club confirmed from the news when it changed, otherwise the recorded one.
 *
 * `verify` is switched on only when the club is actually displayed (the check reads live sources).
 * `refreshKey` makes the saved correction be read again, e.g. after the player screen was closed.
 */
export function useShownClub(
  seed: PlayerSeed | null,
  profile: PlayerProfile | null,
  verify: boolean,
  refreshKey?: unknown,
) {
  const inactive = (profile?.status ?? "active") !== "active";
  const isCoach = (profile?.role ?? seed?.role) === "coach";
  const check = useCurrentClubVerification(verify && !inactive && !isCoach ? profile : null);
  const latin = seed?.latinName ?? "";

  // Read in the same render as the player changes, so a swap never shows the other player's correction.
  const manual = useMemo(() => {
    if (!latin || typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(`fb:club-override:${latin}`);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latin, refreshKey]);

  const verified = check.data;
  const recorded = profile?.club ?? seed?.club ?? null;
  const club = inactive
    ? (profile?.lastClub ?? null)
    : (manual ?? (verified?.status === "changed" ? verified.name : recorded));
  const logo = profile?.clubLogo && (inactive || club === profile.club) ? profile.clubLogo : null;
  return { club, logo };
}
