import { Heart } from "lucide-react";
import { useFavoritePlayers } from "@/hooks/useFavoritePlayers";
import { cn } from "@/lib/utils";
import type { PlayerSeed } from "@/lib/football/types";

export function FavoriteButton({ seed, className }: { seed: PlayerSeed; className?: string }) {
  const { isFavorite, toggle, pending } = useFavoritePlayers();
  const favorite = isFavorite(seed);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle(seed);
      }}
      aria-label={favorite ? `إزالة ${seed.displayName} من المفضّلة` : `إضافة ${seed.displayName} إلى المفضّلة`}
      aria-pressed={favorite}
      className={cn(
        "glass-panel flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
        favorite && "text-primary",
        className,
      )}
    >
      <Heart className={cn("h-4 w-4", favorite && "fill-current")} aria-hidden />
    </button>
  );
}
