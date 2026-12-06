import { useEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import { initialsOf } from "@/lib/football/format";
import { cn } from "@/lib/utils";

interface Props {
  src: string | null | undefined;
  name: string;
  latinName?: string | undefined;
  /** Size comes from here (e.g. `h-24 w-24`). */
  className?: string | undefined;
  /** Which side of the face-off: draws a coloured ring around the photo. */
  tone?: "a" | "b" | undefined;
  /** Small avatar: initials only, no glass layers. */
  compact?: boolean | undefined;
}

/** Round photo that fades in; shows initials when there is no photo or it cannot load. */
export function Portrait({ src, name, latinName, className, tone, compact = false }: Props) {
  const [state, setState] = useState<"loading" | "ready" | "failed">(src ? "loading" : "failed");
  const ref = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!src) return setState("failed");
    const img = ref.current;
    setState(img && img.complete && img.naturalWidth > 0 ? "ready" : "loading");
  }, [src]);

  return (
    <span
      className={cn(
        "relative block shrink-0 rounded-full",
        tone === "a" && "cmp-ring-a",
        tone === "b" && "cmp-ring-b",
        className,
      )}
    >
      <span
        className={cn(
          "bubble-shell absolute overflow-hidden rounded-full",
          tone ? "inset-[3px]" : "inset-0",
        )}
      >
        {src && state !== "failed" ? (
          <img
            ref={ref}
            src={src}
            alt={`صورة اللاعب ${name}`}
            decoding="async"
            onLoad={() => setState("ready")}
            onError={() => setState("failed")}
            className={cn(
              "absolute inset-0 h-full w-full scale-105 object-cover object-top transition-opacity duration-500",
              state === "ready" ? "opacity-100" : "opacity-0",
            )}
            style={{ direction: "ltr" }}
          />
        ) : null}
        {state !== "ready" ? (
          <span className="absolute inset-0 flex flex-col items-center justify-center bg-secondary/50">
            {compact ? null : <Users className="h-5 w-5 text-primary/80" aria-hidden />}
            <span
              className={cn(
                "font-display font-semibold text-silver/90",
                compact ? "text-xs" : "text-lg",
              )}
            >
              {initialsOf(latinName ?? name)}
            </span>
          </span>
        ) : null}
        {compact ? null : (
          <>
            <span className="bubble-lens pointer-events-none absolute inset-0 rounded-full" />
            <span className="bubble-rim pointer-events-none absolute inset-0 rounded-full" />
          </>
        )}
      </span>
    </span>
  );
}
