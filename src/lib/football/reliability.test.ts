/// <reference types="bun" />
import { afterEach, expect, test } from "bun:test";
import { cacheDrop, cacheGet, cacheSet, cacheSize } from "./cache.server";
import { sameClub, verifyCurrentClub, type ClubSourceProvider, type Query } from "./club-verify.server";

afterEach(() => cacheDrop(""));

test("trimming the cache keeps last-good fallbacks and drops older regular entries", () => {
  cacheSet("engine-last:messi", "fallback", 60_000);
  for (let i = 0; i < 1600; i++) cacheSet(`regular:${i}`, i, 60_000);
  expect(cacheSize()).toBeLessThan(1600);
  expect(cacheSize()).toBeGreaterThan(900); // never wiped wholesale
  expect(cacheGet("engine-last:messi")).toBe("fallback");
  expect(cacheGet("regular:1599")).toBe(1599); // newest survives
  expect(cacheGet("regular:0")).toBeNull(); // oldest dropped
});

test("club matching: same club in different spellings", () => {
  expect(sameClub("Al Nassr", "Al-Nassr FC")).toBe(true);
  expect(sameClub("Inter", "Inter Milan")).toBe(true);
  expect(sameClub("Barcelona", "FC Barcelona")).toBe(true);
  expect(sameClub("Paris Saint-Germain", "Paris Saint Germain FC")).toBe(true);
  expect(sameClub("النصر", "نادي النصر")).toBe(true);
  expect(sameClub("الهلال", "الهلال")).toBe(true);
});

test("club matching: namesakes, reserve and youth sides are different clubs", () => {
  expect(sameClub("Barcelona", "Barcelona SC")).toBe(false);
  expect(sameClub("Real Madrid", "Real Madrid Castilla")).toBe(false);
  expect(sameClub("Inter", "Inter Miami CF")).toBe(false);
  expect(sameClub("Liverpool", "Liverpool Montevideo")).toBe(false);
  expect(sameClub("Manchester City", "Manchester United")).toBe(false);
  expect(sameClub("Arsenal", "Arsenal U21")).toBe(false);
  expect(sameClub(null, "Arsenal")).toBe(false);
});

test("a failed verification is retried within minutes, not hours", async () => {
  const query: Query = { latinName: "Nobody Here", birthDate: null, nationality: null, club: null };
  let calls = 0;
  const provider: ClubSourceProvider = {
    id: "down", label: "down", reliability: 1,
    async observe() {
      calls++;
      return null;
    },
  };
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    expect((await verifyCurrentClub(query, [provider])).status).toBe("unavailable");
    const afterFirst = calls;
    clock += 60_000; // 1 minute later: still the remembered failure, sources are not hammered
    await verifyCurrentClub(query, [provider]);
    expect(calls).toBe(afterFirst);
    clock += 6 * 60_000; // past the short window: tries the sources again
    await verifyCurrentClub(query, [provider]);
    expect(calls).toBeGreaterThan(afterFirst);
  } finally {
    Date.now = realNow;
  }
});
