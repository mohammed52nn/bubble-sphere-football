import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { StadiumBackground } from "@/components/football/StadiumBackground";
import { ResearchBox } from "@/components/football/ResearchBox";
import { BubbleField } from "@/components/football/BubbleField";
import { PlayerProfileOverlay } from "@/components/football/PlayerProfileOverlay";
import { SmartLoaderInline, SmartLoaderScreen } from "@/components/football/SmartLoader";
import { useBubbleField } from "@/hooks/useBubbleField";
import { useOnline } from "@/hooks/useSmartProgress";
import { discoverPlayers, getPlayerProfile } from "@/lib/football.functions";
import type { PlayerSeed } from "@/lib/football/types";
import { HOME_SIZE } from "@/lib/football/home-pool";
import { rememberPlayers } from "@/lib/football/seen-players";


const TITLE = "فقاعات كرة القدم — اكتشف اللاعبين";
const DESCRIPTION =
  "اكتشف لاعبي كرة القدم عبر فقاعات تفاعلية: ابحث باسم لاعب أو نادٍ أو دوري، وافتح ملفات عربية بالمسيرة والإنجازات والنادي الحالي وأحدث الأخبار بمصادرها.";

export const Route = createFileRoute("/")({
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
  const openPlayer = useCallback((seed: PlayerSeed, from?: { x: number; y: number }) => {
    setOrigin(from ?? null);
    setActive(seed);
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

  const paused = active !== null || typing;

  const needSeeds = useCallback(async () => {
    const result = await discoverPlayers({ data: { query: query || null, exclude: [] } });
    return result.players;
  }, [query]);

  const field = useBubbleField({ capacity, paused, onNeedSeeds: needSeeds });
  const { reset } = field;

  const players = discovery.data?.players;
  useEffect(() => {
    if (players && players.length > 0) {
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
        onSubmit={(next) => setQuery(next)}
        onClear={() => setQuery("")}
        onShuffle={() => setRefreshCount((count) => count + 1)}
        onFocusChange={setTyping}
      />

      <SmartLoaderInline active={searching} done={!discovery.isFetching} />

      <BubbleField
        bubbles={field.bubbles}
        layouts={field.layouts}
        loading={!bootDone || (field.bubbles.length === 0 && discovery.isFetching)}
        failed={discovery.isError}
        activeId={active?.id ?? null}
        onOpen={openPlayer}
        onRetry={() => void discovery.refetch()}
      />


      <p className="text-center text-[11px] text-muted-foreground">
        اضغط على أي فقاعة لعرض ملف اللاعب — لن تتغير الفقاعات أثناء القراءة.
      </p>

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
