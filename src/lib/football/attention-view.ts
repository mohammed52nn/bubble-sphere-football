/**
 * Pure view logic for the "attention" card of a profile: how many times people read the player's Wikipedia
 * page in the last 60 days, whether that is rising or falling, and the little chart of it.
 */
import type { Attention } from "./types";

export type Trend = "up" | "down" | "flat";

export interface AttentionView {
  /** "12 ألف", "9,500", "1.2 مليون". */
  totalLabel: string;
  days: number;
  trend: Trend;
  trendLabel: string;
  /** SVG path of the line, and of the area under it, in a `width × height` box. Empty when there are too few days to draw. */
  line: string;
  area: string;
  /** Where the busiest day is, for a marker. */
  peak: { x: number; y: number } | null;
}

/** Western digits with a thousands separator, or "ألف" / "مليون" for big numbers. */
export function compactCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  const whole = Math.round(n);
  if (whole >= 1_000_000) return `${String(Math.round((whole / 1_000_000) * 10) / 10)} مليون`;
  if (whole >= 10_000) return `${Math.round(whole / 1000)} ألف`;
  return whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const mean = (values: readonly number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;

/** The last third of the days against the first third: clearly more is rising, clearly less is falling. */
export function trendOf(series: readonly number[]): Trend {
  if (series.length < 6) return "flat";
  const third = Math.max(3, Math.floor(series.length / 3));
  const ratio = (mean(series.slice(-third)) + 1) / (mean(series.slice(0, third)) + 1);
  return ratio > 1.3 ? "up" : ratio < 0.77 ? "down" : "flat";
}

const TREND_LABEL: Record<Trend, string> = { up: "في ارتفاع", down: "في انخفاض", flat: "مستقر" };

const fixed = (n: number) => String(Math.round(n * 10) / 10);

/** The line and area paths of a series in a `width × height` box with `pad` around it; a flat series is a middle line. */
export function sparkline(
  series: readonly number[],
  width: number,
  height: number,
  pad = 4,
): { line: string; area: string; peak: { x: number; y: number } | null } {
  if (series.length < 2 || width <= 2 * pad || height <= 2 * pad)
    return { line: "", area: "", peak: null };
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min;
  const step = (width - 2 * pad) / (series.length - 1);
  const points = series.map((value, index) => ({
    x: pad + index * step,
    y: span === 0 ? height / 2 : height - pad - ((value - min) / span) * (height - 2 * pad),
  }));
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${fixed(p.x)} ${fixed(p.y)}`).join(" ");
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const area = `${line} L${fixed(last.x)} ${fixed(height)} L${fixed(first.x)} ${fixed(height)} Z`;
  const peakIndex = span === 0 ? -1 : series.indexOf(max);
  const peakPoint = points[peakIndex];
  return {
    line,
    area,
    peak: peakPoint ? { x: Number(fixed(peakPoint.x)), y: Number(fixed(peakPoint.y)) } : null,
  };
}

export function attentionView(attention: Attention, width = 300, height = 56): AttentionView {
  const trend = trendOf(attention.series);
  return {
    totalLabel: compactCount(attention.total),
    days: attention.days,
    trend,
    trendLabel: TREND_LABEL[trend],
    ...sparkline(attention.series, width, height),
  };
}
