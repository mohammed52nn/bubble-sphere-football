import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { suggestPlayers } from "@/lib/football.functions";
import { HOME_POOL } from "@/lib/football/home-pool";
import { readSeenPlayers } from "@/lib/football/seen-players";
import {
  MAX_CHARS,
  MIN_CHARS,
  localSuggestions,
  mergeSuggestions,
  usableWeb,
  type LocalPerson,
  type SuggestReply,
  type Suggestion,
} from "@/lib/football/suggest";

/** The typing must pause this long before the web is asked: a name being typed is not asked letter by letter. */
const PAUSE_MS = 260;

/** Everyone the app already knows by name. When two names match equally, the earlier one is shown first. */
const KNOWN: LocalPerson[] = [...HOME_POOL.player, ...HOME_POOL.keeper, ...HOME_POOL.coach];

export interface SearchSuggestions {
  rows: Suggestion[];
  /** The web answer is still on its way (or the typing has not paused yet). */
  pending: boolean;
}

/**
 * Suggestions for the search box. Rows from names already on the device appear at once, with no network;
 * Wikidata's follow after a short pause and are only added after them, so nothing moves under a finger.
 * The web part is optional: if it fails, the instant rows simply stay.
 */
export function useSearchSuggestions(draft: string, focused: boolean): SearchSuggestions {
  const typed = draft.trim();
  const long = typed.length >= MIN_CHARS;

  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(typed), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  // Players seen on this device are read once each time the box gets focus, not on every key.
  const seen = useMemo<LocalPerson[]>(() => (focused ? readSeenPlayers() : []), [focused]);
  const local = useMemo(
    () => (long ? localSuggestions(typed, [...seen, ...KNOWN]) : []),
    [long, typed, seen],
  );

  const web = useQuery({
    queryKey: ["suggest", asked],
    queryFn: () => suggestPlayers({ data: { query: asked } }),
    enabled: focused && asked.length >= MIN_CHARS && asked.length <= MAX_CHARS,
    staleTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // The last answer is kept while the next one loads, so web rows do not vanish between keystrokes.
  const [last, setLast] = useState<SuggestReply | null>(null);
  useEffect(() => {
    if (web.data) setLast(web.data);
  }, [web.data]);

  const settled = !long || !focused || (asked === typed && !web.isFetching);
  const rows = useMemo(
    () => (long ? mergeSuggestions(local, usableWeb(typed, last), settled) : []),
    [long, local, typed, last, settled],
  );
  return { rows, pending: long && focused && !settled };
}
