import { useEffect } from "react";
import { Heart, Pin, PinOff, Share2, Swords } from "lucide-react";
import type { PlayerSeed } from "@/lib/football/types";
import { cn } from "@/lib/utils";

interface Props {
  seed: PlayerSeed;
  origin: { x: number; y: number };
  pinned: boolean;
  favorite: boolean;
  onTogglePin: () => void;
  onToggleFavorite: () => void;
  onShare: () => void;
  /** Start a comparison with this player; left out for people who are not players (coaches). */
  onCompare?: (() => void) | undefined;
  onClose: () => void;
}

const WIDTH = 224;

/** Small glass menu that appears over a bubble after a long press. */
export function BubbleMenu({
  seed,
  origin,
  pinned,
  favorite,
  onTogglePin,
  onToggleFavorite,
  onShare,
  onCompare,
  onClose,
}: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const vw = typeof window === "undefined" ? 360 : window.innerWidth;
  const left = Math.min(Math.max(origin.x - WIDTH / 2, 12), Math.max(12, vw - WIDTH - 12));
  const top = Math.max(origin.y + 24, 72);

  return (
    <div className="fixed inset-0 z-50" onClick={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div
        role="menu"
        aria-label={`خيارات ${seed.displayName}`}
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-rise-in absolute rounded-2xl p-1.5"
        style={{ left, top, width: WIDTH }}
      >
        <p className="truncate px-3 pt-1.5 pb-1 text-center text-xs font-medium text-muted-foreground">
          {seed.displayName}
        </p>
        <MenuItem
          icon={pinned ? <PinOff className="h-4 w-4" aria-hidden /> : <Pin className="h-4 w-4" aria-hidden />}
          label={pinned ? "إلغاء التثبيت" : "تثبيت اللاعب"}
          onClick={() => {
            onTogglePin();
            onClose();
          }}
        />
        <MenuItem
          icon={<Heart className={cn("h-4 w-4", favorite && "fill-current")} aria-hidden />}
          label={favorite ? "إزالة من المفضّلة" : "إضافة إلى المفضّلة"}
          onClick={() => {
            onToggleFavorite();
            onClose();
          }}
        />
        {onCompare ? (
          <MenuItem
            icon={<Swords className="h-4 w-4" aria-hidden />}
            label="قارن مع لاعب آخر"
            onClick={() => {
              onCompare();
              onClose();
            }}
          />
        ) : null}
        <MenuItem
          icon={<Share2 className="h-4 w-4" aria-hidden />}
          label="مشاركة اللاعب"
          onClick={() => {
            onShare();
            onClose();
          }}
        />
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-foreground transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="text-primary">{icon}</span>
      {label}
    </button>
  );
}
