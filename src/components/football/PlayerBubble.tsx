import { memo, useRef, useState } from "react";
import { Pin, Users } from "lucide-react";
import type { PlayerSeed } from "@/lib/football/types";
import { initialsOf, seededRandom } from "@/lib/football/format";
import { playSound } from "@/lib/football/sound";
import { cn } from "@/lib/utils";

export interface BubbleLayout {
  left: number;
  top: number;
  size: number;
  depth: number;
}

interface Props {
  seed: PlayerSeed;
  layout: BubbleLayout;
  phase: "entering" | "live" | "exiting";
  selected?: boolean;
  pinned?: boolean;
  /** Long press (or right click): offer pin / favourite. */
  onMenu?: ((seed: PlayerSeed, origin: { x: number; y: number }) => void) | undefined;
  onOpen: (seed: PlayerSeed, origin?: { x: number; y: number }) => void;
}

const HOLD_MS = 480;
const MOVE_TOLERANCE = 10;

function PlayerBubbleBase({ seed, layout, phase, selected = false, pinned = false, onMenu, onOpen }: Props) {
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancelHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const [imageFailed, setImageFailed] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [sheen, setSheen] = useState(0);

  const driftX = 8 + seededRandom(seed.id, 1) * 12;
  const driftY = 10 + seededRandom(seed.id, 2) * 16;
  const duration = 22 + seededRandom(seed.id, 3) * 16;
  const delay = seededRandom(seed.id, 4) * 8;
  const glint = 11 + seededRandom(seed.id, 5) * 8;
  const showImage = Boolean(seed.image) && !imageFailed;

  // The bright highlight on the glass follows the finger / mouse across the sphere.
  const trackPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    const el = event.currentTarget;
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    el.style.setProperty("--mx", `${Math.min(88, Math.max(12, ((event.clientX - box.left) / box.width) * 100))}%`);
    el.style.setProperty("--my", `${Math.min(88, Math.max(10, ((event.clientY - box.top) / box.height) * 100))}%`);
  };
  const resetPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.style.removeProperty("--mx");
    event.currentTarget.style.removeProperty("--my");
  };

  return (
    <div
      className="absolute"
      style={{
        insetInlineStart: `${layout.left}%`,
        top: `${layout.top}%`,
        width: `${layout.size}%`,
        opacity: layout.depth,
        zIndex: selected ? 20 : Math.round(layout.depth * 10),
      }}
    >
      <div
        className={cn(
          "animate-bubble-float relative",
          phase === "entering" && "animate-bubble-enter",
          phase === "exiting" && "animate-bubble-exit",
          selected && "bubble-selected",
        )}
        style={
          {
            "--drift-x": driftX,
            "--drift-y": driftY,
            "--float-duration": `${duration}s`,
            "--float-delay": `-${delay}s`,
            "--glint-duration": `${glint}s`,
          } as React.CSSProperties
        }
      >
        {/* soft ground shadow — bubble feels suspended */}
        <span
          aria-hidden
          className={cn(
            "bubble-ground pointer-events-none absolute inset-x-[16%] -bottom-[9%] h-[12%] rounded-full transition-opacity duration-500",
            selected ? "opacity-50" : "opacity-90",
          )}
        />
        <button
          type="button"
          onPointerDown={(event) => {
            held.current = false;
            cancelHold();
            if (onMenu && event.button === 0) {
              const el = event.currentTarget;
              const timer = window.setTimeout(() => {
                hold.current = null;
                held.current = true;
                setPressed(false);
                try {
                  navigator.vibrate?.(18);
                } catch {
                  /* not supported */
                }
                const box = el.getBoundingClientRect();
                onMenu(seed, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
              }, HOLD_MS);
              hold.current = { timer, x: event.clientX, y: event.clientY };
            }
            setPressed(true);
            setSheen((value) => value + 1);
            playSound("tap");
          }}
          onPointerMove={(event) => {
            trackPointer(event);
            const start = hold.current;
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) cancelHold();
          }}
          onPointerUp={() => {
            cancelHold();
            setPressed(false);
          }}
          onPointerCancel={() => {
            cancelHold();
            setPressed(false);
          }}
          onContextMenu={(event) => {
            // The phone's own long-press menu would hide ours; right click on desktop opens ours.
            event.preventDefault();
            if (onMenu && !held.current) {
              held.current = true;
              const box = event.currentTarget.getBoundingClientRect();
              onMenu(seed, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
            }
          }}
          onPointerLeave={(event) => {
            cancelHold();
            setPressed(false);
            resetPointer(event);
          }}
          onClick={(event) => {
            if (held.current) {
              held.current = false;
              return;
            }
            const box = event.currentTarget.getBoundingClientRect();
            onOpen(seed, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
          }}
          aria-label={`عرض ملف اللاعب ${seed.displayName}`}
          style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
          className={cn(
            "bubble-shell group relative block aspect-square w-full overflow-hidden rounded-full transition-[transform,translate,scale,box-shadow] duration-[600ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            selected
              ? "-translate-y-1.5 scale-[1.08] shadow-[var(--shadow-lift)]"
              : pressed
                ? "scale-[0.95]"
                : "hover:scale-[1.04]",
          )}
        >
          {showImage ? (
            <img
              src={seed.image ?? ""}
              alt={`صورة اللاعب ${seed.displayName}`}
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
              className="absolute inset-0 h-full w-full scale-105 object-cover object-top"
              style={{ direction: "ltr" }}
            />
          ) : (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-secondary/50">
              <Users className="h-5 w-5 text-primary/80" aria-hidden />
              <span className="font-display text-lg font-semibold text-silver/90">
                {initialsOf(seed.latinName)}
              </span>
            </span>
          )}

          {/* liquid-glass lens: bright edge, caustics, soft glow */}
          <span className="bubble-lens pointer-events-none absolute inset-0 rounded-full" />
          {/* slow drifting soft glow */}
          <span className="bubble-glint pointer-events-none absolute -inset-[15%] rounded-full" />
          {/* crisp highlight that follows the pointer */}
          <span className="bubble-spec pointer-events-none absolute inset-0 rounded-full" />
          {/* bright rim with faint colour fringes */}
          <span className="bubble-rim pointer-events-none absolute inset-0 rounded-full" />
          {sheen > 0 && (
            <span
              key={sheen}
              className="animate-sheen pointer-events-none absolute -inset-y-4 start-0 w-1/3 bg-silver/25 blur-md"
            />
          )}

          {/* readability scrim behind the name */}
          <span
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 rounded-b-full"
            style={{
              background:
                "linear-gradient(to top, oklch(0.14 0.04 258 / 88%) 0%, oklch(0.14 0.04 258 / 45%) 55%, transparent 100%)",
            }}
          />

          {/* name plate */}
          <span className="glass-chip absolute inset-x-1.5 bottom-[6%] rounded-full px-1.5 py-[3px] text-center">
            <span className="block truncate text-[11px] leading-tight font-medium text-foreground text-glow">
              {seed.displayName}
            </span>
          </span>

          {pinned && (
            <span
              aria-label="لاعب مثبَّت"
              className="glass-chip absolute top-1.5 start-1.5 flex h-5 w-5 items-center justify-center rounded-full"
            >
              <Pin className="h-3 w-3 -rotate-45 text-primary" aria-hidden />
            </span>
          )}

          {seed.hasNews && (
            <span className="animate-soft-pulse absolute top-1.5 end-1.5 rounded-full bg-accent/90 px-1.5 py-[1px] text-[9px] font-semibold text-accent-foreground">
              جديد
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

/** Layout objects are rebuilt on every list change, so compare their values, not identity. */
export const PlayerBubble = memo(
  PlayerBubbleBase,
  (a, b) =>
    a.seed === b.seed &&
    a.phase === b.phase &&
    a.selected === b.selected &&
    a.pinned === b.pinned &&
    a.onMenu === b.onMenu &&
    a.onOpen === b.onOpen &&
    a.layout.left === b.layout.left &&
    a.layout.top === b.layout.top &&
    a.layout.size === b.layout.size &&
    a.layout.depth === b.layout.depth,
);
