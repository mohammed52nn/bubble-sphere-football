import { describe, expect, test } from "bun:test";
import { MAX_PINS, mergePinned, togglePin } from "./pinned";
import type { PlayerSeed } from "./types";

const seed = (id: string, role?: PlayerSeed["role"]): PlayerSeed => ({
  id, ...(role ? { role } : {}), displayName: id, latinName: id, club: null, nationality: null,
  position: null, fame: "high" as never, reason: null, image: null, imageSource: null,
  imageKind: "fallback", hasNews: false,
});

describe("pins", () => {
  test("toggle pins then unpins", () => {
    const a = seed("a");
    const on = togglePin([], a);
    expect(on.changed).toBe("pinned");
    expect(togglePin(on.pins, a).changed).toBe("unpinned");
  });
  test("refuses beyond the limit", () => {
    let pins: PlayerSeed[] = [];
    for (let i = 0; i < MAX_PINS; i++) pins = togglePin(pins, seed(`p${i}`)).pins;
    expect(togglePin(pins, seed("x")).changed).toBe("full");
  });
  test("merge keeps pins first, no duplicates, role balance", () => {
    const fresh = [seed("k1", "keeper"), seed("c1", "coach"), ...Array.from({ length: 9 }, (_, i) => seed(`n${i}`, "player"))];
    const { visible, pool } = mergePinned([seed("k1", "keeper"), seed("zz", "player")], fresh, 11);
    expect(visible[0]?.id).toBe("k1");
    expect(visible.filter((s) => s.id === "k1")).toHaveLength(1);
    expect(visible).toHaveLength(11);
    expect(visible.filter((s) => s.role === "keeper")).toHaveLength(1);
    expect(pool).toHaveLength(0);
  });
});
