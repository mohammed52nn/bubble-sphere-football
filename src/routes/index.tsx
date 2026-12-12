import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { StadiumBackground } from "@/components/football/StadiumBackground";
import { ResearchBox } from "@/components/football/ResearchBox";
import { BubbleField } from "@/components/football/BubbleField";
import { BubbleMenu } from "@/components/football/BubbleMenu";
import { MenuDrawer, type FavoritesState } from "@/components/football/MenuDrawer";
import { CompareEntry } from "@/components/football/compare/CompareEntry";
import { ComparePlayersOverlay } from "@/components/football/compare/ComparePlayersOverlay";
import { PlayerProfileOverlay } from "@/components/football/PlayerProfileOverlay";
import { SmartLoaderInline, SmartLoaderScreen } from "@/components/football/SmartLoader";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useBubbleField } from "@/hooks/useBubbleField";
import { useFavoritePlayers } from "@/hooks/useFavoritePlayers";
import { useOnline } from "@/hooks/useSmartProgress";
import { useRecentPlayers } from "@/hooks/useRecentPlayers";
import { discoverPlayers, getPlayerProfile } from "@/lib/football.functions";
import type { PlayerSeed } from "@/lib/football/types";
import { HOME_SIZE } from "@/lib/football/home-pool";
import { compareSeedsFromParams, isCoachSeed, parseCompareParams } from "@/lib/football/compare";
import { favoriteToSeed } from "@/lib/football/favorites";
import { rememberPlayers } from "@/lib/football/seen-players";
import { parseShareParams, seedFromShare, sharePlayer } from "@/lib/football/share";
import { readPins, togglePin, writePins } from "@/lib/football/pinned";


const TITLE = "فقاعات كرة القدم — اكتشف اللاعبين";
const DESCRIPTION =
  "اكتشف لاعبي كرة القدم عبر فقاعات تفاعلية: ابحث باسم لاعب أو نادٍ أو دوري، وافتح ملفات عربية بالمسيرة والإنجازات والنادي الحالي وأحدث الأخبار بمصادرها.";

export const Route = createFileRoute("/")({
  // ?p=… opens one player; ?a=…&b=… opens a comparison between two players.
  validateSearch: (search: Record<string, unknown>) => ({
    ...parseShareParams(search),
    ...parseCompareParams(search),
  }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bubble-sphere-football.lovable.app/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bubble-sphere-football.lovable.app/" }],
  }),
  component: Index,
});

function Index() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState<PlayerSeed | null>(null);
  // Where the tapped bubble was, so the profile can open out of it.
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  // Profiles opened on this device: the "Recent" part of the menu.
  const recents = useRecentPlayers();
  const { remember } = recents;
  const openPlayer = useCallback(
    (seed: PlayerSeed, from?: { x: number; y: number }) => {
      setOrigin(from ?? null);
      setActive(seed);
      remember(seed);
    },
    [remember],
  );
  // Player comparison: both sides empty, one chosen (from a bubble's menu) or both (from a shared link).
  const [compare, setCompare] = useState<{ a: PlayerSeed | null; b: PlayerSeed | null } | null>(null);
  // A shared link opens straight away: ?p=name a player's profile, ?a=…&b=… a comparison.
  const shared = Route.useSearch();
  useEffect(() => {
    const seed = seedFromShare(shared);
    if (seed) openPlayer(seed);
    const pair = compareSeedsFromParams(shared);
    if (pair) setCompare(pair);
    // only on first load of the link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [refreshCount, setRefreshCount] = useState(0);
  // Same number of bubbles on every device: 9 players + 1 goalkeeper + 1 coach.
  const capacity = HOME_SIZE;

  const discovery = useQuery({
    queryKey: ["discover", query, refreshCount],
    queryFn: () => discoverPlayers({ data: { query: query || null, exclude: [] } }),
    staleTime: 5 * 60 * 1000,
    retry: 0,
  });

  // Pinned players (per device): they stay in the field and are never swapped out.
  const [pins, setPins] = useState<PlayerSeed[]>([]);
  const pinsRef = useRef<PlayerSeed[]>([]);
  const getPinned = useCallback(() => {
    if (pinsRef.current.length === 0) pinsRef.current = readPins();
    return pinsRef.current;
  }, []);
  useEffect(() => setPins(getPinned()), [getPinned]);
  const pinnedIds = useMemo(() => new Set(pins.map((p) => p.id)), [pins]);

  const favorites = useFavoritePlayers();
  const [menu, setMenu] = useState<{ seed: PlayerSeed; origin: { x: number; y: number } } | null>(null);
  const openMenu = useCallback((seed: PlayerSeed, from: { x: number; y: number }) => setMenu({ seed, origin: from }), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const pinToggle = (seed: PlayerSeed) => {
    const result = togglePin(pinsRef.current, seed);
    if (result.changed === "full") {
      toast.error("وصلت إلى الحد الأقصى من اللاعبين المثبَّتين. ألغِ تثبيت أحدهم أولًا.");
      return;
    }
    pinsRef.current = result.pins;
    writePins(result.pins);
    setPins(result.pins);
    toast.success(result.changed === "pinned" ? "تم تثبيت اللاعب في الفقاعات." : "تم إلغاء تثبيت اللاعب.");
  };

  // The home menu (the round button at the top): favourites, pins, a guide and the profiles opened last.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, loading: authLoading } = useAuthSession();
  const navigate = useNavigate();
  const href = useLocation({ select: (location) => location.href });
  const favoriteSeeds = useMemo(
    () => (drawerOpen ? favorites.favorites.map(favoriteToSeed) : []),
    [drawerOpen, favorites.favorites],
  );
  const favoritesState: FavoritesState = authLoading
    ? { status: "loading" }
    : !user
      ? { status: "signed-out" }
      : favorites.loading
        ? { status: "loading" }
        : favorites.failed
          ? { status: "failed" }
          : { status: "ready", items: favoriteSeeds };

  const paused = active !== null || typing || menu !== null || compare !== null || drawerOpen;

  const needSeeds = useCallback(async () => {
    const result = await discoverPlayers({ data: { query: query || null, exclude: [] } });
    return result.players;
  }, [query]);

  const field = useBubbleField({ capacity, paused, onNeedSeeds: needSeeds, getPinned });
  const { reset } = field;

  // Players the comparison can suggest straight away: the bubbles on screen, pinned and favourite players.
  const compareOpen = compare !== null;
  const compareSeeds = useMemo(() => {
    if (!compareOpen) return [];
    const seen = new Set<string>();
    const out: PlayerSeed[] = [];
    for (const seed of [...field.bubbles.map((bubble) => bubble.seed), ...pins, ...favorites.favorites.map(favoriteToSeed)]) {
      if (isCoachSeed(seed) || seen.has(seed.id)) continue;
      seen.add(seed.id);
      out.push(seed);
    }
    return out;
  }, [compareOpen, field.bubbles, pins, favorites.favorites]);

  const players = discovery.data?.players;
  useEffect(() => {
    if (players) {
      reset(players);
      rememberPlayers(players);
    }
  }, [players, reset]);

  useEffect(() => {
    if (discovery.isError) toast.error("تعذّر إتمام البحث. حاول مرة أخرى.");
  }, [discovery.isError]);

  const online = useOnline();
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    if (field.bubbles.length > 0) setBooted(true);
  }, [field.bubbles.length]);

  const bootDone = booted;
  const searching = !bootDone ? false : discovery.isFetching;


  const profile = useQuery({
    queryKey: ["profile", active?.id],
    enabled: active !== null,
    staleTime: 10 * 60 * 1000,
    retry: 0,
    queryFn: () => {
      if (!active) throw new Error("No selected player");
      return getPlayerProfile({
        data: {
          latinName: active.latinName,
          displayName: active.displayName,
          ...(active.qid ? { qid: active.qid } : {}),
          ...(active.role ? { role: active.role } : {}),
          refresh: false,
        },
      });
    },
  });

  const refresh = useMutation({
    mutationFn: () => {
      if (!active) throw new Error("No selected player");
      return getPlayerProfile({
        data: {
          latinName: active.latinName,
          displayName: active.displayName,
          ...(active.qid ? { qid: active.qid } : {}),
          ...(active.role ? { role: active.role } : {}),
          refresh: true,
        },
      });
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["profile", active?.id], result);
      toast.success("تم تحديث المعلومات.");
    },
    onError: () => toast.error("تعذّر تحديث المعلومات الآن."),
  });

  const interpretation = useMemo(
    () => discovery.data?.interpretation ?? null,
    [discovery.data?.interpretation],
  );

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden">
      <StadiumBackground />

      <SmartLoaderScreen
        active={!bootDone}
        done={bootDone}
        offline={!online}
        failed={discovery.isError}
        onRetry={() => void discovery.refetch()}
      />

      <ResearchBox
        value={query}
        busy={discovery.isFetching}
        interpretation={interpretation}
        sources={discovery.data?.researchSources ?? []}
        onSubmit={(next) => setQuery(next)}
        onClear={() => setQuery("")}
        onShuffle={() => setRefreshCount((count) => count + 1)}
        onFocusChange={setTyping}
        aboveSearch={<CompareEntry onOpen={() => setCompare({ a: null, b: null })} />}
        onOpenMenu={() => setDrawerOpen(true)}
        menuOpen={drawerOpen}
      />

      <SmartLoaderInline active={searching} done={!discovery.isFetching} />

      <BubbleField
        bubbles={field.bubbles}
        layouts={field.layouts}
        loading={!bootDone || (field.bubbles.length === 0 && discovery.isFetching)}
        failed={discovery.isError}
        activeId={active?.id ?? null}
        pinnedIds={pinnedIds}
        onMenu={openMenu}
        onOpen={openPlayer}
        onRetry={() => void discovery.refetch()}
      />


      <p className="text-center text-[11px] text-muted-foreground">
        اضغط على أي فقاعة لعرض ملف اللاعب — واضغط مطوّلًا للتثبيت أو المفضّلة أو المقارنة أو المشاركة.
      </p>
      {menu && (
        <BubbleMenu
          seed={menu.seed}
          origin={menu.origin}
          pinned={pinnedIds.has(menu.seed.id)}
          favorite={favorites.isFavorite(menu.seed)}
          onTogglePin={() => pinToggle(menu.seed)}
          onToggleFavorite={() => favorites.toggle(menu.seed)}
          onCompare={isCoachSeed(menu.seed) ? undefined : () => setCompare({ a: menu.seed, b: null })}
          onShare={() => {
            void sharePlayer(menu.seed).then((result) => {
              if (result === "copied") toast.success("تم نسخ رابط اللاعب.");
              if (result === "unsupported") toast.error("المشاركة غير مدعومة على هذا الجهاز.");
            });
          }}
          onClose={closeMenu}
        />
      )}

      {drawerOpen && (
        <MenuDrawer
          favorites={favoritesState}
          pins={pins}
          recent={recents.recent}
          onOpenPlayer={openPlayer}
          onUnpin={pinToggle}
          onSearch={setQuery}
          onClearRecent={recents.clear}
          onSignIn={() => void navigate({ to: "/auth", search: { redirect: href } })}
          onOpenFavorites={() => void navigate({ to: "/favorites" })}
          onOpenHall={() => void navigate({ to: "/players" })}
          onRetryFavorites={() => void favorites.refetch()}
          onClose={() => setDrawerOpen(false)}
        />
      )}

      <section className="glass-card relative mx-auto mt-6 mb-[max(1rem,env(safe-area-inset-bottom))] max-w-xl px-5 py-5 text-sm leading-relaxed text-muted-foreground">
        <h2 className="mb-2 text-base font-semibold text-foreground">كيف تكتشف اللاعبين؟</h2>
        <p>
          تعرض الفقاعات مجموعة من لاعبي كرة القدم تتجدد كل فترة. ابحث باسم لاعب أو نادٍ أو دوري، ثم افتح ملف أي لاعب
          لتجد نبذة عربية ومسيرته وإنجازاته وناديه الحالي المُتحقَّق منه وأحدث الأخبار بمصادرها.
        </p>
        <Link to="/players" className="mt-3 inline-block font-medium text-primary">
          تعرّف على ملفات لاعبين كرة القدم ←
        </Link>
      </section>

      {/* Before the player screen in the page, so a player opened from the comparison appears on top of it. */}
      {compare && (
        <ComparePlayersOverlay
          initialA={compare.a}
          initialB={compare.b}
          knownSeeds={compareSeeds}
          profileOpen={active !== null}
          onOpenProfile={openPlayer}
          onClose={() => setCompare(null)}
        />
      )}

      {active && (
        <PlayerProfileOverlay
          seed={active}
          profile={profile.data ?? null}
          loading={profile.isLoading}
          failed={profile.isError}
          refreshing={refresh.isPending}
          onRefresh={() => refresh.mutate()}
          origin={origin}
          onClose={() => setActive(null)}
        />
      )}
    </main>
  );
}
