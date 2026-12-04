import { expect, test } from "bun:test";
import { favoritePlayerKey, favoriteRowFor } from "./favorites";
import type { PlayerSeed } from "./types";

const seed: PlayerSeed = {
  id: "salah",
  displayName: "محمد صلاح",
  latinName: "Mohamed Salah",
  club: null,
  nationality: null,
  position: null,
  fame: "global",
  reason: null,
  image: null,
  imageSource: null,
  imageKind: "fallback",
  hasNews: false,
};

test("a favorite keeps the same player key across app surfaces", () => {
  expect(favoritePlayerKey("  Mohamed   Salah ")).toBe("mohamed salah");
  expect(favoritePlayerKey(seed.latinName)).toBe("mohamed salah");
});

test("a favorite cannot be created without an account", () => {
  expect(() => favoriteRowFor(seed, "")).toThrow("A signed-in user is required");
  expect(favoriteRowFor(seed, "user-123").user_id).toBe("user-123");
});
