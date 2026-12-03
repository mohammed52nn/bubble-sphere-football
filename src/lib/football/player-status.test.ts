/// <reference types="bun" />
import { expect, test } from "bun:test";
import { deriveStatus } from "./player-status";

const now = new Date("2026-12-03");
const career = (rows: [string, string][]) => rows.map(([period, club]) => ({ period, club }));

test("a death date wins and keeps the last club", () => {
  const r = deriveStatus({ deathDate: "2022-12-29", birthDate: "1940-10-23", club: null, coach: false, now,
    career: career([["1956–1974", "سانتوس"], ["1975–1977", "كوزموس"]]) });
  expect(r.status).toBe("deceased");
  expect(r.lastClub).toBe("كوزموس");
  expect(r.lastYear).toBe(1977);
});

test("a player with an old last season is retired", () => {
  const r = deriveStatus({ deathDate: null, birthDate: "1977-08-17", club: null, coach: false, now,
    career: career([["1998–2010", "أ"], ["2010–2014", "ب"]]) });
  expect(r.status).toBe("retired");
  expect(r.lastClub).toBe("ب");
});

test("a player with an open club is active, even when old enough to be near the end", () => {
  const cr7 = deriveStatus({ deathDate: null, birthDate: "1985-02-05", club: "النصر", coach: false, now, career: career([["2023–", "النصر"]]) });
  expect(cr7.status).toBe("active");
  const veteran = deriveStatus({ deathDate: null, birthDate: "1975-01-01", club: "نادٍ", coach: false, now, career: career([["2001–", "نادٍ"]]) });
  expect(veteran.status).toBe("retired"); // open stint with no end date, but 51 years old
});

test("a free agent from this year is not called retired; a coach is never retired", () => {
  expect(deriveStatus({ deathDate: null, birthDate: "1996-05-05", club: null, coach: false, now, career: career([["2020–2026", "ج"]]) }).status).toBe("active");
  expect(deriveStatus({ deathDate: null, birthDate: "1970-01-18", club: null, coach: true, now, career: career([["1990–2006", "د"]]) }).status).toBe("active");
  expect(deriveStatus({ deathDate: "2024-01-01", birthDate: "1941-01-01", club: null, coach: true, now, career: [] }).status).toBe("deceased");
});

test("an unknown career for a young player stays active", () => {
  expect(deriveStatus({ deathDate: null, birthDate: "2003-01-01", club: null, coach: false, now, career: [] }).status).toBe("active");
});
