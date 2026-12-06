import { ChevronLeft, Swords } from "lucide-react";

/** The glass bar above the search box that opens the head-to-head screen. */
export function CompareEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="قارن بين اللاعبين"
      className="glass-panel animate-rise-in group relative mb-2.5 flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 ring-1 ring-white/25">
        <Swords className="h-[18px] w-[18px] text-primary" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="font-display block text-sm font-semibold text-foreground">
          قارن بين اللاعبين
        </span>
        <span className="block text-[11px] tracking-wide text-muted-foreground">
          Compare Players
        </span>
      </span>
      <ChevronLeft
        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover:-translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}
