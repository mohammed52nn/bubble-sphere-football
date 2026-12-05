import { useCallback } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "./useAuthSession";
import { favoritePlayerKey, favoriteChangeFor, type FavoriteChange, type FavoritePlayer } from "@/lib/football/favorites";
import type { PlayerSeed } from "@/lib/football/types";

export function useFavoritePlayers() {
  const { user } = useAuthSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const href = useLocation({ select: (location) => location.href });
  const queryKey = ["favorites", user?.id ?? "anonymous"] as const;
  const pendingWrites = useIsMutating({ mutationKey: queryKey });

  const query = useQuery({
    queryKey,
    enabled: !!user,
    staleTime: 30 * 1000,
    queryFn: async (): Promise<FavoritePlayer[]> => {
      if (!user) throw new Error("Sign-in required");
      const { data, error } = await supabase
        .from("favorite_players")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const mutation = useMutation({
    mutationKey: queryKey,
    mutationFn: async (change: FavoriteChange) => {
      if (!user) throw new Error("Sign-in required");
      if (change.kind === "remove") {
        const { error } = await supabase
          .from("favorite_players")
          .delete()
          .eq("id", change.id)
          .eq("user_id", change.userId);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("favorite_players").insert(change.row);
      if (error) throw error;
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<FavoritePlayer[]>(queryKey);
      queryClient.setQueryData<FavoritePlayer[]>(queryKey, (old = []) => {
        if (change.kind === "remove") return old.filter((row) => row.id !== change.id);
        if (!user) return old;
        const row = change.row;
        const optimistic: FavoritePlayer = {
          id: `pending-${row.player_key}`,
          user_id: row.user_id,
          player_key: row.player_key,
          latin_name: row.latin_name,
          display_name: row.display_name,
          qid: row.qid ?? null,
          image: row.image ?? null,
          created_at: new Date().toISOString(),
        };
        return [optimistic, ...old];
      });
      return { previous, removed: change.kind === "remove" };
    },
    onError: (_error, _seed, context) => {
      queryClient.setQueryData(queryKey, context?.previous ?? []);
      toast.error("تعذّر تحديث المفضّلة. حاول مرة أخرى.");
    },
    onSuccess: (_data, _seed, context) => {
      toast.success(context?.removed ? "تمت إزالة اللاعب من المفضّلة." : "تمت إضافة اللاعب إلى المفضّلة.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const isFavorite = useCallback((seed: PlayerSeed) => {
    const key = favoritePlayerKey(seed.latinName);
    return (query.data ?? []).some((row) => row.player_key === key);
  }, [query.data]);

  const toggle = useCallback((seed: PlayerSeed) => {
    if (!user) {
      toast.info("سجّل الدخول لحفظ اللاعب في مفضّلتك.");
      void navigate({ to: "/auth", search: { redirect: href } });
      return;
    }
    if (queryClient.isMutating({ mutationKey: queryKey }) > 0 || !query.isSuccess) return;
    const current = queryClient.getQueryData<FavoritePlayer[]>(queryKey) ?? [];
    mutation.mutate(favoriteChangeFor(seed, user.id, current));
  }, [href, mutation, navigate, user, queryClient, queryKey, query.isSuccess]);

  return {
    favorites: query.data ?? [],
    loading: query.isLoading,
    failed: query.isError,
    isFavorite,
    toggle,
    pending: pendingWrites > 0 || (!!user && !query.isSuccess),
    refetch: query.refetch,
  };
}
