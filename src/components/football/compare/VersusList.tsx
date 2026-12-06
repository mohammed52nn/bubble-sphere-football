import { useState } from "react";
import { formatMetric, type VersusMetric } from "@/lib/football/compare";
import { cn } from "@/lib/utils";

type Tab = "all" | "club" | "nt";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "club", label: "مع الأندية" },
  { id: "nt", label: "مع المنتخب" },
];

/** Head-to-head bars: the first player grows from the centre to the right, the second to the left. */
export function VersusList({
  metrics,
  nameA,
  nameB,
}: {
  metrics: readonly VersusMetric[];
  nameA: string;
  nameB: string;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const hasClub = metrics.some((m) => m.id.startsWith("club_"));
  const hasNt = metrics.some((m) => m.id.startsWith("nt_"));
  const showTabs = hasClub && hasNt;
  const active: Tab = showTabs ? tab : "all";
  const visible = metrics.filter(
    (m) =>
      active === "all" || (active === "club" ? m.id.startsWith("club_") : m.id.startsWith("nt_")),
  );

  return (
    <div className="glass-card px-4 py-4">
      {showTabs ? (
        <div role="tablist" aria-label="نوع المقارنة" className="mb-4 flex justify-center gap-1.5">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active === item.id
                  ? "bg-white/18 text-foreground ring-1 ring-white/30"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      <div
        dir="ltr"
        className="mb-3 flex items-center justify-between gap-3 text-[11px] font-medium"
      >
        <span className="cmp-text-b flex min-w-0 items-center gap-1.5">
          <span className="cmp-dot-b h-2 w-2 shrink-0 rounded-full" aria-hidden />
          <span className="truncate">{nameB}</span>
        </span>
        <span className="cmp-text-a flex min-w-0 items-center gap-1.5">
          <span className="truncate">{nameA}</span>
          <span className="cmp-dot-a h-2 w-2 shrink-0 rounded-full" aria-hidden />
        </span>
      </div>

      <ul className="space-y-4">
        {visible.map((m, i) => {
          const leaderName = m.leader === "a" ? nameA : nameB;
          return (
            <li
              key={`${active}-${m.id}-${m.a}-${m.b}`}
              className="reveal"
              style={{ "--i": i } as React.CSSProperties}
            >
              <p className="text-center text-xs font-medium text-silver">{m.label}</p>
              <div dir="ltr" className="mt-1.5 flex items-center gap-2">
                <span
                  className={cn(
                    "w-[4.5rem] shrink-0 text-start text-lg font-bold tabular-nums",
                    m.leader === "b" ? "cmp-text-b" : "text-foreground/80",
                  )}
                >
                  {formatMetric(m.b, m.decimals)}
                </span>
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-[3px]" aria-hidden>
                  <span className="bar-track block h-2.5 overflow-hidden rounded-s-full">
                    <span
                      className="cmp-bar-b animate-cmp-grow block h-full w-full origin-right"
                      style={
                        {
                          transform: `scaleX(${Math.max(m.ratioB, m.b > 0 ? 0.03 : 0)})`,
                          "--i": i,
                        } as React.CSSProperties
                      }
                    />
                  </span>
                  <span className="bar-track block h-2.5 overflow-hidden rounded-e-full">
                    <span
                      className="cmp-bar-a animate-cmp-grow block h-full w-full origin-left"
                      style={
                        {
                          transform: `scaleX(${Math.max(m.ratioA, m.a > 0 ? 0.03 : 0)})`,
                          "--i": i,
                        } as React.CSSProperties
                      }
                    />
                  </span>
                </div>
                <span
                  className={cn(
                    "w-[4.5rem] shrink-0 text-end text-lg font-bold tabular-nums",
                    m.leader === "a" ? "cmp-text-a" : "text-foreground/80",
                  )}
                >
                  {formatMetric(m.a, m.decimals)}
                </span>
              </div>
              <p className="mt-1 text-center text-[10px] text-muted-foreground">
                {m.leader === "tie" ? "متقاربان" : `الأعلى: ${leaderName}`}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
