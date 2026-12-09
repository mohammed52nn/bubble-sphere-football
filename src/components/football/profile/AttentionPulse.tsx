import { attentionView } from "@/lib/football/attention-view";
import type { Attention } from "@/lib/football/types";

/**
 * How many times people read the player's Wikipedia page in the last 60 days, with the little chart of it.
 * Public page-read counts: free, no key. The time axis runs left to right like any chart of numbers.
 */
export function AttentionPulse({ attention }: { attention: Attention }) {
  const view = attentionView(attention);
  const arrow = view.trend === "up" ? "↗" : view.trend === "down" ? "↘" : "→";
  return (
    <div className="glass-card px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-xl font-bold text-foreground">{view.totalLabel}</p>
        <span className="text-xs text-silver">
          <span aria-hidden>{arrow} </span>
          {view.trendLabel}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        عدد قراءات صفحة ويكيبيديا خلال آخر {view.days} يومًا
      </p>
      {view.line && (
        <div dir="ltr" className="mt-2 text-accent">
          <svg
            viewBox="0 0 300 56"
            className="block h-auto w-full"
            role="img"
            aria-label={`رسم يوضح قراءات الصفحة خلال ${view.days} يومًا، والاتجاه ${view.trendLabel}`}
          >
            <path d={view.area} fill="currentColor" opacity="0.14" />
            <path
              d={view.line}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {view.peak && <circle cx={view.peak.x} cy={view.peak.y} r="3" fill="currentColor" />}
          </svg>
        </div>
      )}
    </div>
  );
}
