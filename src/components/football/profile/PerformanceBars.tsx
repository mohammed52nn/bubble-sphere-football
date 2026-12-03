import type { ClubBar } from "@/lib/football/profile-view";
import { ClubLogo } from "./ClubLogo";

/** Matches and goals per club, drawn only from real numbers; scales are per metric, never invented. */
export function PerformanceBars({ rows }: { rows: ClubBar[] }) {
  const maxMatches = Math.max(1, ...rows.map((r) => r.matches));
  const maxGoals = Math.max(1, ...rows.map((r) => r.goals));
  return (
    <ul className="glass-card space-y-3 px-4 py-4" aria-label="الأداء مع كل نادٍ">
      {rows.map((row, index) => (
        <li key={`${row.club}-${index}`} className="reveal" style={{ "--i": index } as React.CSSProperties}>
          <p className="mb-1.5 flex items-center gap-2 text-xs font-medium text-foreground">
            <ClubLogo src={row.logo} alt="" className="h-4 w-4" />
            <span className="truncate">{row.club}</span>
          </p>
          <Bar label="مباريات" value={row.matches} ratio={row.matches / maxMatches} tone="matches" />
          <Bar label="أهداف" value={row.goals} ratio={row.goals / maxGoals} tone="goals" />
        </li>
      ))}
    </ul>
  );
}

function Bar({ label, value, ratio, tone }: { label: string; value: number; ratio: number; tone: "matches" | "goals" }) {
  return (
    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
      <span className="w-11 shrink-0">{label}</span>
      <span className="bar-track h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden>
        <span
          className={`bar-fill block h-full w-full rounded-full ${tone === "goals" ? "bar-fill-goals" : ""}`}
          style={{ transform: `scaleX(${Math.max(ratio, value > 0 ? 0.03 : 0)})` }}
        />
      </span>
      <span className="w-9 shrink-0 text-end font-medium text-foreground tabular-nums" style={{ direction: "ltr" }}>
        {value}
      </span>
    </div>
  );
}
