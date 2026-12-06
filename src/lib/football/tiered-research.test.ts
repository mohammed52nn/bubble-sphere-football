import { afterEach, expect, test } from "bun:test";
import { cacheDrop } from "./cache.server";
import { needsDeeperSearch, needsProfileSummary, safeResearchUrl, sourceContainsQuote, tieredSearch } from "./tiered-research.server";
import type { EngineResult } from "./search-engine.server";

afterEach(() => cacheDrop(""));
const salah: EngineResult = { hits: [{ latinName: "Mohamed Salah", displayName: "محمد صلاح", club: "ليفربول" }], interpretation: "محمد صلاح" };
const ronaldo: EngineResult = { hits: [{ latinName: "Ronaldo", displayName: "رونالدو", club: null }], interpretation: "هداف مونديال 2002" };

test("محمد صلاح resolves for free without an AI call", async () => {
  let calls = 0;
  const result = await tieredSearch("محمد صلاح", { free: async () => salah, ai: async () => { calls++; return ronaldo; } });
  expect(result?.hits[0]?.latinName).toBe("Mohamed Salah");
  expect(calls).toBe(0);
});

test("unanswered query deepens with AI and repeated requests share a cached answer", async () => {
  let calls = 0;
  const deps = { free: async () => null, ai: async () => { calls++; await Promise.resolve(); return ronaldo; } };
  const results = await Promise.all([tieredSearch("هداف كأس العالم 2002", deps), tieredSearch("هداف كأس العالم 2002", deps)]);
  await tieredSearch("هداف كأس العالم 2002", deps);
  expect(results[0]?.hits[0]?.latinName).toBe("Ronaldo");
  expect(calls).toBe(1);
});

test("compound question is not satisfied by a broad nationality-only result", () => {
  expect(needsDeeperSearch("حارس مغربي يلعب في الدوري السعودي", salah)).toBe(true);
  expect(needsDeeperSearch("ليفربول", salah)).toBe(false);
});

test("credit failure keeps available free results and does not repeatedly call AI", async () => {
  let calls = 0;
  const deps = { free: async () => salah, ai: async () => { calls++; throw new Error("402"); } };
  expect(await tieredSearch("هداف كأس العالم 2002", deps)).toEqual(salah);
  expect(await tieredSearch("هداف كأس العالم 2002", deps)).toEqual(salah);
  expect(calls).toBe(1);
});

test("source URLs reject private addresses, credentials and lookalike domains", () => {
  expect(safeResearchUrl("https://en.wikipedia.org/wiki/Ronaldo")?.hostname).toBe("en.wikipedia.org");
  for (const url of ["http://127.0.0.1", "https://localhost", "https://bbc.com.evil.test/x", "https://user:pass@bbc.com/x", "https://bbc.com:8080/x"]) expect(safeResearchUrl(url)).toBeNull();
});

test("an invented quote cannot pass source verification", () => {
  expect(sourceContainsQuote("Ronaldo won the Golden Boot with eight goals.", "won the Golden Boot with eight goals")).toBe(true);
  expect(sourceContainsQuote("Ronaldo won the Golden Boot with eight goals.", "Salah plays for Trabzonspor")).toBe(false);
});

test("profile AI never runs for pack players, existing biographies or missing evidence", () => {
  expect(needsProfileSummary(true, null, true)).toBe(false);
  expect(needsProfileSummary(false, "نبذة محفوظة", true)).toBe(false);
  expect(needsProfileSummary(false, null, false)).toBe(false);
  expect(needsProfileSummary(false, null, true)).toBe(true);
});