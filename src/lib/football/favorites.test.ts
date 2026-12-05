import { expect, test } from "bun:test";
import { favoriteChangeFor, favoritePlayerKey, favoriteRowFor, type FavoritePlayer } from "./favorites";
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

const saved: FavoritePlayer = {
  id: "saved-salah", user_id: "user-123", player_key: "mohamed salah",
  latin_name: "Mohamed Salah", display_name: "محمد صلاح", qid: null,
  image: null, created_at: "2026-12-05T00:00:00Z",
};

test("adding a favorite stays an insert after the optimistic heart is filled", () => {
  const favorites: FavoritePlayer[] = [];
  const change = favoriteChangeFor(seed, "user-123", favorites);
  favorites.push({ ...saved, id: "pending-mohamed salah" });
  expect(change.kind).toBe("add");
  if (change.kind !== "add") throw new Error("Expected an insert");
  expect(change.row.user_id).toBe("user-123");
  expect(change.row.player_key).toBe("mohamed salah");
});

test("removing a favorite keeps its real record ID after optimistic removal", () => {
  const favorites = [saved];
  const change = favoriteChangeFor(seed, "user-123", favorites);
  favorites.pop();
  expect(change).toEqual({ kind: "remove", id: "saved-salah", userId: "user-123", playerKey: "mohamed salah" });
});

test("each account has its own favorite write", () => {
  const change = favoriteChangeFor(seed, "user-456", [saved]);
  expect(change.kind).toBe("add");
  if (change.kind !== "add") throw new Error("Expected an insert");
  expect(change.row.user_id).toBe("user-456");
});
