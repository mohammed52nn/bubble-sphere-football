import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search, X } from "lucide-react";
import { Portrait } from "./Portrait";
import { discoverPlayers } from "@/lib/football.functions";
import { buildSuggestions, isCoachSeed, isSamePlayer, seededRng } from "@/lib/football/compare";
import { playSound } from "@/lib/football/sound";
import type { PlayerSeed } from "@/lib/football/types";

interface Props {
  side: "a" | "b";
  /** The player already chosen for the other side (never offered again, and used to rank similar players). */
  other: PlayerSeed | null;
  /** Players we already know (bubbles on screen, favourites). */
  pool: readonly PlayerSeed[];
  /** Extra random batches fetched with "new suggestions". */
  fresh: readonly PlayerSeed[];
  freshBusy: boolean;
  /** Ids already shown in earlier rounds, so new suggestions really are new. */
  recent: ReadonlySet<string>;
  onShown: (ids: string[]) => void;
  onLoadFresh: () => void;
  onPick: (seed: PlayerSeed) => void;
  onClose?: (() => void) | undefined;
}

function PlayerChip({
  seed,
  hint,
  onPick,
}: {
  seed: PlayerSeed;
  hint: string | null;
  onPick: (seed: PlayerSeed) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        playSound("tap");
        onPick(seed);
      }}
      className="glass-panel flex w-full min-w-0 items-center gap-2.5 rounded-2xl px-2.5 py-2 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Portrait
        src={seed.image}
        name={seed.displayName}
        latinName={seed.latinName}
        compact
        className="h-10 w-10 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground">
          {seed.displayName}
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {hint ?? seed.club ?? seed.position ?? " "}
        </span>
      </span>
    </button>
  );
}

/** Choose a player for one side: quick suggestions, or a search by Arabic / English name. */
export function PlayerPicker({
  side,
  other,
  pool,
  fresh,
  freshBusy,
  recent,
  onShown,
  onLoadFresh,
  onPick,
  onClose,
}: Props) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [round, setRound] = useState(1);

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(draft.trim()), 380);
    return () => window.clearTimeout(id);
  }, [draft]);

  const searching = query.length >= 2;
  const search = useQuery({
    queryKey: ["compare-search", query],
    enabled: searching,
    staleTime: 5 * 60 * 1000,
    retry: 0,
    // Free name search only: this one runs while the person types, so it must never spend AI credits.
    queryFn: () => discoverPlayers({ data: { query, exclude: [], freeOnly: true } }),
  });

  const raw = search.data?.players ?? [];
  const sameAsOther = other ? raw.some((p) => isSamePlayer(other, p)) : false;
  const results = raw
    .filter((p) => !isCoachSeed(p) && !(other && isSamePlayer(other, p)))
    .slice(0, 6);

  const suggestions = useMemo(
    () =>
      buildSuggestions({
        base: other,
        pool: [...pool, ...fresh],
        recent,
        limit: 8,
        random: seededRng(round * 7919 + (side === "a" ? 1 : 2)),
      }),
    [other, pool, fresh, recent, round, side],
  );

  // Nothing known yet (the bubbles have not loaded): ask for a first batch.
  useEffect(() => {
    if (pool.length + fresh.length < 6) onLoadFresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title = side === "a" ? "اختر اللاعب الأول" : "اختر اللاعب الثاني";

  return (
    <div className="glass-card animate-rise-in px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-silver">{title}</h3>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الاختيار"
            className="glass-panel flex h-7 w-7 items-center justify-center rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(draft.trim());
        }}
        className="glass-panel search-field flex items-center gap-2 rounded-full px-3 py-2"
      >
        <Search className="h-4 w-4 shrink-0 text-primary/90" aria-hidden />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          enterKeyHint="search"
          placeholder="اسم اللاعب بالعربية أو الإنجليزية..."
          aria-label={title}
          className="min-w-0 flex-1 bg-transparent py-1 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
        />
        {draft.length > 0 ? (
          <button
            type="button"
            aria-label="مسح"
            onClick={() => {
              setDraft("");
              setQuery("");
            }}
            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </form>

      {searching ? (
        <div className="mt-3" aria-live="polite">
          {search.isFetching && raw.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-muted-foreground">
              جارٍ البحث عن «{query}»...
            </p>
          ) : search.isError ? (
            <p className="px-1 py-3 text-center text-xs text-muted-foreground">
              تعذّر البحث الآن. حاول مرة أخرى.
            </p>
          ) : results.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs leading-relaxed text-muted-foreground">
              {sameAsOther
                ? "هذا هو اللاعب الآخر نفسه، اختر لاعبًا مختلفًا."
                : "لم نجد نتيجة مؤكدة. جرّب الاسم الكامل أو بلغة أخرى."}
            </p>
          ) : (
            <>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {results.map((seed) => (
                  <li key={seed.id} className="min-w-0">
                    <PlayerChip
                      seed={seed}
                      hint={[seed.club, seed.position].filter(Boolean).join(" · ") || null}
                      onPick={onPick}
                    />
                  </li>
                ))}
              </ul>
              {sameAsOther ? (
                <p className="mt-2 px-1 text-[11px] text-muted-foreground">
                  لا يمكن مقارنة اللاعب بنفسه.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="text-xs text-muted-foreground">
              {other ? "اقتراحات قريبة من اللاعب الآخر" : "اقتراحات سريعة"}
            </p>
            <button
              type="button"
              onClick={() => {
                playSound("refresh");
                onShown(suggestions.map((s) => s.seed.id));
                setRound((value) => value + 1);
                onLoadFresh();
              }}
              disabled={freshBusy}
              className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-foreground disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RefreshCw className={`h-3 w-3 ${freshBusy ? "animate-spin" : ""}`} aria-hidden />
              اقتراحات جديدة
            </button>
          </div>
          {suggestions.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-muted-foreground">
              {freshBusy
                ? "جارٍ جلب اقتراحات..."
                : "لا اقتراحات الآن. اكتب اسم لاعب في الخانة أعلاه."}
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              {suggestions.map(({ seed, reason }) => (
                <li key={seed.id} className="min-w-0">
                  <PlayerChip
                    seed={seed}
                    hint={reason ?? seed.club ?? seed.position}
                    onPick={onPick}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
