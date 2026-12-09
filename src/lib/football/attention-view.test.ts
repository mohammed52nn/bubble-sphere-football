import { describe, expect, test } from "bun:test";
import { attentionView, compactCount, sparkline, trendOf } from "./attention-view";

describe("counts", () => {
  test("small numbers keep their digits with a separator; big ones are shortened in Arabic", () => {
    expect(compactCount(0)).toBe("0");
    expect(compactCount(850)).toBe("850");
    expect(compactCount(9500)).toBe("9,500");
    expect(compactCount(9999.4)).toBe("9,999");
    expect(compactCount(12_000)).toBe("12 ألف");
    expect(compactCount(12_600)).toBe("13 ألف");
    expect(compactCount(1_200_000)).toBe("1.2 مليون");
    expect(compactCount(3_000_000)).toBe("3 مليون");
  });

  test("nonsense is zero, never NaN or a minus sign", () => {
    for (const bad of [Number.NaN, -5, Number.POSITIVE_INFINITY])
      expect(compactCount(bad)).toBe("0");
  });
});

describe("trend", () => {
  const rising = Array.from({ length: 60 }, (_, i) => 100 + i * 10);
  const falling = [...rising].reverse();

  test("clearly more at the end is rising, clearly less is falling, about the same is steady", () => {
    expect(trendOf(rising)).toBe("up");
    expect(trendOf(falling)).toBe("down");
    expect(trendOf(Array.from({ length: 60 }, (_, i) => 500 + (i % 2) * 10))).toBe("flat");
  });

  test("a short series says nothing", () => {
    expect(trendOf([1, 2, 3])).toBe("flat");
    expect(trendOf([])).toBe("flat");
  });

  test("a quiet page waking up (from zero) is rising, and zeros throughout are steady", () => {
    expect(trendOf([...Array(30).fill(0), ...Array(30).fill(50)])).toBe("up");
    expect(trendOf(Array(60).fill(0))).toBe("flat");
  });
});

describe("sparkline", () => {
  test("the line goes from the left edge to the right edge, lowest value at the bottom", () => {
    const { line, area, peak } = sparkline([0, 10, 5], 100, 40, 4);
    expect(line).toBe("M4 36 L50 4 L96 20");
    expect(area).toBe("M4 36 L50 4 L96 20 L96 40 L4 40 Z");
    expect(peak).toEqual({ x: 50, y: 4 });
  });

  test("a flat series is a middle line with no peak marker", () => {
    expect(sparkline([7, 7, 7], 100, 40, 4)).toEqual({
      line: "M4 20 L50 20 L96 20",
      area: "M4 20 L50 20 L96 20 L96 40 L4 40 Z",
      peak: null,
    });
  });

  test("too few points or a box too small to draw in gives nothing", () => {
    expect(sparkline([], 100, 40)).toEqual({ line: "", area: "", peak: null });
    expect(sparkline([5], 100, 40)).toEqual({ line: "", area: "", peak: null });
    expect(sparkline([1, 2], 6, 40, 4)).toEqual({ line: "", area: "", peak: null });
  });

  test("every coordinate is a finite number inside the box", () => {
    const series = Array.from({ length: 60 }, (_, i) => Math.round(1000 + 900 * Math.sin(i / 4)));
    const { line } = sparkline(series, 300, 56);
    const numbers = [...line.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    expect(numbers).toHaveLength(120);
    for (let i = 0; i < numbers.length; i += 2) {
      expect(numbers[i]).toBeGreaterThanOrEqual(4);
      expect(numbers[i]).toBeLessThanOrEqual(296);
      expect(numbers[i + 1]).toBeGreaterThanOrEqual(4);
      expect(numbers[i + 1]).toBeLessThanOrEqual(52);
    }
  });
});

describe("the whole view", () => {
  test("label, days, trend and chart together", () => {
    const series = Array.from({ length: 60 }, (_, i) => 100 + i * 10);
    const view = attentionView({ total: 12_000, days: 60, series });
    expect(view.totalLabel).toBe("12 ألف");
    expect(view.days).toBe(60);
    expect(view.trend).toBe("up");
    expect(view.trendLabel).toBe("في ارتفاع");
    expect(view.line.startsWith("M4 ")).toBe(true);
    expect(view.peak).not.toBeNull();
  });
});
