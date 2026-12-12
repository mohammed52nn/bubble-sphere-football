import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  MAX_RECENT,
  clearRecent,
  readRecent,
  recentAgo,
  rememberOpened,
  writeRecent,
  type RecentPlayer,
} from "./recent";
import type { PlayerSeed } from "./types";

const seed = (id: string, extra: Partial<PlayerSeed> = {}): PlayerSeed => ({
  id,
  displayName: `لاعب ${id}`,
  latinName: `Player ${id}`,
  club: null,
  nationality: null,
  position: null,
  fame: "known",
  reason: null,
  image: null,
  imageSource: null,
  imageKind: "fallback",
  hasNews: false,
  ...extra,
});

/** Bun has no browser storage: a plain in-memory stand-in with the three calls the module uses. */
class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

const scope = globalThis as unknown as { localStorage?: unknown };
let before: unknown;
let storage: MemoryStorage;
beforeEach(() => {
  before = scope.localStorage;
  storage = new MemoryStorage();
  scope.localStorage = storage;
});
afterEach(() => {
  if (before === undefined) delete scope.localStorage;
  else scope.localStorage = before;
});

const NOW = 1_800_000_000_000;

describe("remembering opened profiles", () => {
  test("the newest opening goes to the top with its time", () => {
    const list = rememberOpened(rememberOpened([], seed("a"), NOW), seed("b"), NOW + 5);
    expect(list.map((entry) => entry.seed.id)).toEqual(["b", "a"]);
    expect(list[0]?.at).toBe(NOW + 5);
  });

  test("opening the same player again moves him up instead of listing him twice", () => {
    let list = rememberOpened([], seed("a"), NOW);
    list = rememberOpened(list, seed("b"), NOW + 1);
    list = rememberOpened(list, seed("c"), NOW + 2);
    list = rememberOpened(list, seed("a"), NOW + 3);
    expect(list.map((entry) => entry.seed.id)).toEqual(["a", "c", "b"]);
    expect(list[0]?.at).toBe(NOW + 3);
  });

  test("the same person under another id or letter case is still one entry", () => {
    let list = rememberOpened([], seed("x1", { latinName: "Mohamed Salah" }), NOW);
    list = rememberOpened(list, seed("x2", { latinName: "mohamed salah" }), NOW + 1);
    expect(list).toHaveLength(1);
    expect(list[0]?.seed.id).toBe("x2");
  });

  test("two different Wikidata items with one name stay two entries", () => {
    let list = rememberOpened([], seed("p1", { latinName: "Pelé", qid: "Q1" }), NOW);
    list = rememberOpened(list, seed("p2", { latinName: "Pelé", qid: "Q2" }), NOW + 1);
    expect(list.map((entry) => entry.seed.qid)).toEqual(["Q2", "Q1"]);
  });

  test("only the last MAX_RECENT are kept and the oldest falls away", () => {
    let list: RecentPlayer[] = [];
    for (let i = 0; i < MAX_RECENT + 3; i++) list = rememberOpened(list, seed(`n${i}`), NOW + i);
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]?.seed.id).toBe(`n${MAX_RECENT + 2}`);
    expect(list.some((entry) => entry.seed.id === "n0")).toBe(false);
  });

  test("the list it was given is never changed", () => {
    const first = rememberOpened([], seed("a"), NOW);
    const copy = JSON.stringify(first);
    rememberOpened(first, seed("b"), NOW + 1);
    expect(JSON.stringify(first)).toBe(copy);
  });
});

describe("the stored list", () => {
  test("what is written is read back unchanged", () => {
    const list = rememberOpened(
      rememberOpened(
        [],
        seed("a", {
          club: "نادي الهلال",
          image: "https://img.example/a.jpg",
          imageKind: "photo",
          qid: "Q9",
          role: "keeper",
        }),
        NOW,
      ),
      seed("b"),
      NOW + 1,
    );
    writeRecent(list);
    expect(readRecent()).toEqual(list);
  });

  test("nothing stored, damaged text or something that is not a list all read as empty", () => {
    expect(readRecent()).toEqual([]);
    storage.setItem("fb:recent", "{not json");
    expect(readRecent()).toEqual([]);
    storage.setItem("fb:recent", JSON.stringify({ seed: seed("a"), at: NOW }));
    expect(readRecent()).toEqual([]);
  });

  test("damaged entries are skipped and the good ones are kept", () => {
    storage.setItem(
      "fb:recent",
      JSON.stringify([
        null,
        "text",
        { seed: seed("ok1"), at: NOW },
        { seed: seed("no-time") },
        { seed: seed("bad-time"), at: "yesterday" },
        { seed: { id: "no-names" }, at: NOW },
        { seed: { ...seed("blank"), displayName: "   " }, at: NOW },
        { at: NOW },
        { seed: seed("ok2"), at: NOW - 1 },
      ]),
    );
    expect(readRecent().map((entry) => entry.seed.id)).toEqual(["ok1", "ok2"]);
  });

  test("an entry from an older version, with fields missing, is completed so it still opens", () => {
    storage.setItem(
      "fb:recent",
      JSON.stringify([
        { seed: { id: "old", displayName: "لاعب قديم", latinName: "Old Timer" }, at: NOW },
      ]),
    );
    expect(readRecent()[0]?.seed).toEqual({
      id: "old",
      displayName: "لاعب قديم",
      latinName: "Old Timer",
      club: null,
      nationality: null,
      position: null,
      fame: "known",
      reason: null,
      image: null,
      imageSource: null,
      imageKind: "fallback",
      hasNews: false,
    });
  });

  test("a photo address makes it a photo, wrong kinds of value fall back to safe ones", () => {
    storage.setItem(
      "fb:recent",
      JSON.stringify([
        {
          seed: {
            ...seed("a"),
            image: "https://img.example/a.jpg",
            imageKind: "photo",
            club: 7,
            fame: "legend",
            role: "referee",
            hasNews: "yes",
          },
          at: NOW,
        },
      ]),
    );
    const read = readRecent()[0]?.seed;
    expect(read?.imageKind).toBe("photo");
    expect(read?.club).toBeNull();
    expect(read?.fame).toBe("known");
    expect(read?.role).toBeUndefined();
    expect(read?.hasNews).toBe(false);
  });

  test("read back newest first, once per person, at most MAX_RECENT", () => {
    const stored = [
      { seed: seed("old"), at: NOW },
      { seed: seed("new"), at: NOW + 50 },
      { seed: seed("old"), at: NOW + 10 },
      ...Array.from({ length: MAX_RECENT + 4 }, (_, i) => ({
        seed: seed(`f${i}`),
        at: NOW + 100 + i,
      })),
    ];
    storage.setItem("fb:recent", JSON.stringify(stored));
    const read = readRecent();
    expect(read).toHaveLength(MAX_RECENT);
    expect(read.map((entry) => entry.at)).toEqual(
      [...read.map((entry) => entry.at)].sort((a, b) => b - a),
    );
    expect(read.filter((entry) => entry.seed.id === "old")).toHaveLength(0);
  });

  test("writing never stores more than MAX_RECENT", () => {
    const many = Array.from({ length: MAX_RECENT + 5 }, (_, i) => ({
      seed: seed(`m${i}`),
      at: NOW - i,
    }));
    writeRecent(many);
    expect(JSON.parse(storage.data.get("fb:recent") ?? "[]")).toHaveLength(MAX_RECENT);
  });

  test("clearing removes the list", () => {
    writeRecent(rememberOpened([], seed("a"), NOW));
    clearRecent();
    expect(storage.data.has("fb:recent")).toBe(false);
    expect(readRecent()).toEqual([]);
  });

  test("storage that refuses to write or is missing altogether never throws", () => {
    storage.setItem = () => {
      throw new Error("quota");
    };
    expect(() => writeRecent(rememberOpened([], seed("a"), NOW))).not.toThrow();
    delete scope.localStorage;
    expect(readRecent()).toEqual([]);
    expect(() => writeRecent([])).not.toThrow();
    expect(() => clearRecent()).not.toThrow();
  });
});

describe("how long ago", () => {
  const ago = (ms: number) => recentAgo(NOW - ms, NOW);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  test("under a minute is now, and a clock set back never shows a negative time", () => {
    expect(ago(0)).toBe("الآن");
    expect(ago(59_999)).toBe("الآن");
    expect(ago(-5 * MIN)).toBe("الآن");
  });

  test("minutes agree in number the Arabic way", () => {
    expect(ago(MIN)).toBe("منذ دقيقة");
    expect(ago(2 * MIN)).toBe("منذ دقيقتين");
    expect(ago(3 * MIN)).toBe("منذ 3 دقائق");
    expect(ago(10 * MIN)).toBe("منذ 10 دقائق");
    expect(ago(11 * MIN)).toBe("منذ 11 دقيقة");
    expect(ago(59 * MIN + 59_000)).toBe("منذ 59 دقيقة");
  });

  test("hours agree in number the Arabic way", () => {
    expect(ago(HOUR)).toBe("منذ ساعة");
    expect(ago(2 * HOUR)).toBe("منذ ساعتين");
    expect(ago(5 * HOUR)).toBe("منذ 5 ساعات");
    expect(ago(11 * HOUR)).toBe("منذ 11 ساعة");
    expect(ago(23 * HOUR + 59 * MIN)).toBe("منذ 23 ساعة");
  });

  test("days agree in number the Arabic way, and a month or more is said as such", () => {
    expect(ago(DAY)).toBe("منذ يوم");
    expect(ago(2 * DAY)).toBe("منذ يومين");
    expect(ago(7 * DAY)).toBe("منذ 7 أيام");
    expect(ago(11 * DAY)).toBe("منذ 11 يومًا");
    expect(ago(29 * DAY)).toBe("منذ 29 يومًا");
    expect(ago(30 * DAY)).toBe("منذ أكثر من شهر");
    expect(ago(400 * DAY)).toBe("منذ أكثر من شهر");
  });
});
