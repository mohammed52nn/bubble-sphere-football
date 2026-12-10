import { Info } from "lucide-react";
import { UPDATE_NOTICE } from "@/lib/football/compare";
import { cn } from "@/lib/utils";

/**
 * A standing notice at the top of the comparison screen: the comparisons are still being updated.
 * Warm amber on purpose, so it reads as a caution and not as one more neutral note.
 */
export function CompareUpdateNotice({ className }: { className?: string | undefined }) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2.5 rounded-2xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5",
        className,
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden />
      <p className="text-xs leading-relaxed text-amber-50/90">
        <strong className="font-semibold text-amber-200">{UPDATE_NOTICE.title}</strong>
        <span className="mt-0.5 block">{UPDATE_NOTICE.body}</span>
      </p>
    </div>
  );
}
