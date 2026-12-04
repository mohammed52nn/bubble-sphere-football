import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Users } from "lucide-react";
import { toast } from "sonner";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { FavoriteButton } from "@/components/football/FavoriteButton";
import { PlayerProfileOverlay } from "@/components/football/PlayerProfileOverlay";
import { StadiumBackground } from "@/components/football/StadiumBackground";
import { useFavoritePlayers } from "@/hooks/useFavoritePlayers";
import { getPlayerProfile } from "@/lib/football.functions";
import { favoriteToSeed } from "@/lib/football/favorites";
import { initialsOf } from "@/lib/football/format";
import type { PlayerSeed } from "@/lib/football/types";

const URL = "https://bubble-sphere-football.lovable.app/favorites";
const TITLE = "لاعبوك المفضّلون — فقاعات كرة القدم";
const DESCRIPTION = "قائمتك الخاصة باللاعبين المفضّلين، محفوظة في حسابك ومتاحة من أي جهاز.";

export const Route = createFileRoute("/_authenticated/favorites")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FavoritesPage,
});

function FavoritesPage() {
  const queryClient = useQueryClient();
  const { favorites, loading, failed, refetch } = useFavoritePlayers();
  const [active, setActive] = useState<PlayerSeed | null>(null);

  const profile = useQuery({
    queryKey: ["profile", active?.latinName],
    enabled: active !== null,
    staleTime: 10 * 60 * 1000,
    retry: 0,
    queryFn: () => {
      if (!active) throw new Error("No selected player");
      return getPlayerProfile({ data: {
        latinName: active.latinName,
        displayName: active.displayName,
        ...(active.qid ? { qid: active.qid } : {}),
        refresh: false,
      } });
    },
  });

  const refresh = useMutation({
    mutationFn: () => {
      if (!active) throw new Error("No selected player");
      return getPlayerProfile({ data: {
        latinName: active.latinName,
        displayName: active.displayName,
        ...(active.qid ? { qid: active.qid } : {}),
        refresh: true,
      } });
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["profile", result.latinName], result);
      toast.success("تم تحديث المعلومات.");
    },
    onError: () => toast.error("تعذّر تحديث المعلومات الآن."),
  });

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden px-4 py-6">
      <StadiumBackground />
      <div className="relative mx-auto max-w-3xl">
        <header className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold text-foreground">لاعبوك المفضّلون</h1>
            <p className="mt-1 text-sm text-muted-foreground">قائمتك الخاصة، محفوظة في حسابك.</p>
          </div>
          <AccountMenu />
        </header>

        {loading ? (
          <p className="glass-card px-5 py-12 text-center text-sm text-muted-foreground">جارٍ تحميل المفضّلة…</p>
        ) : failed ? (
          <div className="glass-card px-5 py-12 text-center">
            <p className="text-sm text-muted-foreground">تعذّر تحميل المفضّلة.</p>
            <button type="button" onClick={() => void refetch()} className="mt-3 text-sm text-primary">إعادة المحاولة</button>
          </div>
        ) : favorites.length === 0 ? (
          <section className="glass-card px-5 py-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-primary" aria-hidden />
            <h2 className="font-display mt-4 text-xl font-semibold text-foreground">لا يوجد لاعبون مفضّلون بعد</h2>
            <p className="mt-2 text-sm text-muted-foreground">افتح ملف أي لاعب واضغط رمز القلب ليظهر هنا.</p>
            <Link to="/players" className="mt-5 inline-block rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground">
              استكشف اللاعبين
            </Link>
          </section>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {favorites.map((row) => {
              const seed = favoriteToSeed(row);
              return (
                <li key={row.id} className="glass-card flex items-center gap-3 px-4 py-4">
                  <button type="button" onClick={() => setActive(seed)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                    {seed.image ? (
                      <img src={seed.image} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover object-top" />
                    ) : (
                      <span className="glass-panel flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-silver">
                        <Users className="h-5 w-5" aria-hidden />
                        <span className="sr-only">{initialsOf(seed.latinName)}</span>
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="font-display block truncate font-semibold text-foreground">{seed.displayName}</span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground" dir="ltr">{seed.latinName}</span>
                    </span>
                  </button>
                  <FavoriteButton seed={seed} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {active && (
        <PlayerProfileOverlay
          seed={active}
          profile={profile.data ?? null}
          loading={profile.isFetching}
          failed={profile.isError}
          refreshing={refresh.isPending}
          onRefresh={() => refresh.mutate()}
          onClose={() => setActive(null)}
        />
      )}
    </main>
  );
}
