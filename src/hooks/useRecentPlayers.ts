import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearRecent,
  readRecent,
  rememberOpened,
  writeRecent,
  type RecentPlayer,
} from "@/lib/football/recent";
import type { PlayerSeed } from "@/lib/football/types";

/** The profiles opened on this device, newest first: the "Recent" part of the home menu. */
export function useRecentPlayers() {
  const stored = useRef<RecentPlayer[] | null>(null);
  const [recent, setRecent] = useState<RecentPlayer[]>([]);
  // Read on first use and only in the browser: a profile opened from a shared link as the page loads
  // must be added to the saved list, never written over it.
  const current = useCallback(() => (stored.current ??= readRecent()), []);

  useEffect(() => setRecent(current()), [current]);

  const remember = useCallback(
    (seed: PlayerSeed) => {
      const next = rememberOpened(current(), seed, Date.now());
      stored.current = next;
      writeRecent(next);
      setRecent(next);
    },
    [current],
  );

  const clear = useCallback(() => {
    stored.current = [];
    clearRecent();
    setRecent([]);
  }, []);

  return { recent, remember, clear };
}
