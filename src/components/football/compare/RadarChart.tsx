import type { RadarAxis } from "@/lib/football/compare";

const W = 360;
const H = 300;
const CX = 180;
const CY = 150;
const R = 92;
const RINGS = [0.25, 0.5, 0.75, 1];

/** "مباريات الأندية" → two short lines, so labels at the sides never run off the chart. */
function labelLines(label: string): string[] {
  const words = label.split(" ");
  if (label.length <= 9 || words.length < 2) return [label];
  const half = label.length / 2;
  let best = 1;
  let bestGap = Infinity;
  let used = 0;
  for (let i = 0; i < words.length - 1; i += 1) {
    used += (words[i]?.length ?? 0) + 1;
    const gap = Math.abs(used - half);
    if (gap < bestGap) {
      bestGap = gap;
      best = i + 1;
    }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/**
 * Spider chart of real, comparable numbers. Each axis is scaled to the higher of the two players,
 * so the leader touches the edge and the other sits at his share of it (no invented ratings).
 */
export function RadarChart({
  axes,
  nameA,
  nameB,
}: {
  axes: readonly RadarAxis[];
  nameA: string;
  nameB: string;
}) {
  const n = axes.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const point = (i: number, ratio: number): [number, number] => [
    CX + Math.cos(angle(i)) * R * ratio,
    CY + Math.sin(angle(i)) * R * ratio,
  ];
  const poly = (ratios: number[]) =>
    ratios
      .map((r, i) =>
        point(i, Math.max(r, 0.04))
          .map((v) => v.toFixed(1))
          .join(","),
      )
      .join(" ");
  const ring = (level: number) =>
    axes
      .map((_, i) =>
        point(i, level)
          .map((v) => v.toFixed(1))
          .join(","),
      )
      .join(" ");

  return (
    <div className="glass-card px-3 py-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto block w-full max-w-sm"
        role="img"
        aria-label={`مخطط نقاط القوة بين ${nameA} و${nameB} على ${n} مؤشرات`}
        style={{ direction: "ltr" }}
      >
        {RINGS.map((level) => (
          <polygon
            key={level}
            points={ring(level)}
            fill="none"
            stroke="oklch(1 0 0 / 14%)"
            strokeWidth={level === 1 ? 1.2 : 0.8}
          />
        ))}
        {axes.map((axis, i) => {
          const [x, y] = point(i, 1);
          return (
            <line
              key={axis.id}
              x1={CX}
              y1={CY}
              x2={x}
              y2={y}
              stroke="oklch(1 0 0 / 14%)"
              strokeWidth={0.8}
            />
          );
        })}

        <g className="animate-radar-in" style={{ transformOrigin: `${CX}px ${CY}px` }}>
          <polygon
            points={poly(axes.map((a) => a.ratioB))}
            style={{
              fill: "color-mix(in oklab, var(--cmp-b) 26%, transparent)",
              stroke: "var(--cmp-b)",
            }}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <polygon
            points={poly(axes.map((a) => a.ratioA))}
            style={{
              fill: "color-mix(in oklab, var(--cmp-a) 26%, transparent)",
              stroke: "var(--cmp-a)",
            }}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {axes.map((axis, i) => {
            const [bx, by] = point(i, Math.max(axis.ratioB, 0.04));
            const [ax, ay] = point(i, Math.max(axis.ratioA, 0.04));
            return (
              <g key={axis.id}>
                <circle cx={bx} cy={by} r={3} style={{ fill: "var(--cmp-b)" }} />
                <circle cx={ax} cy={ay} r={3} style={{ fill: "var(--cmp-a)" }} />
              </g>
            );
          })}
        </g>

        {axes.map((axis, i) => {
          const [x, y] = point(i, 1.16);
          const cos = Math.cos(angle(i));
          const sin = Math.sin(angle(i));
          const anchor = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
          const lines = labelLines(axis.label);
          const top =
            sin < -0.3
              ? -(lines.length - 1) * 12 - 2
              : sin > 0.3
                ? 12
                : 4 - ((lines.length - 1) * 12) / 2;
          return (
            <text
              key={axis.id}
              x={x}
              y={y}
              textAnchor={anchor}
              fontSize={11}
              fill="oklch(0.9 0.012 248)"
            >
              {lines.map((line, k) => (
                <tspan key={k} x={x} dy={k === 0 ? top : 12}>
                  {line}
                </tspan>
              ))}
            </text>
          );
        })}
      </svg>

      <div className="mt-1 flex items-center justify-center gap-4 text-[11px]">
        <span className="cmp-text-a flex items-center gap-1.5">
          <span className="cmp-dot-a h-2 w-2 rounded-full" aria-hidden />
          {nameA}
        </span>
        <span className="cmp-text-b flex items-center gap-1.5">
          <span className="cmp-dot-b h-2 w-2 rounded-full" aria-hidden />
          {nameB}
        </span>
      </div>
      <p className="mt-2 px-2 text-center text-[10px] leading-relaxed text-muted-foreground">
        كل محور يقارن اللاعبين ببعضهما: صاحب الرقم الأعلى عند الحافة، والآخر بنسبته إليه.
      </p>
    </div>
  );
}
