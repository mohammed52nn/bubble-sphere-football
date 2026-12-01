/// <reference types="bun" />
import { expect, test } from "bun:test";
import { classifyQuery } from "./query-classify";
import { transferProof } from "./transfer-rules";

test("«الدوري السعودي» is a league search, not a nationality", () => {
  expect(classifyQuery("الدوري السعودي").kind).toBe("league");
});
test("«مغربي» is a nationality search", () => {
  expect(classifyQuery("مغربي").kind).toBe("nation");
});
test("a player name is resolved as a name", () => {
  expect(classifyQuery("صلاح").kind).toBe("entity");
});

const now = Date.parse("2026-12-01T00:00:00Z");
const at = new Date(now - 86400000).toISOString();
const art = (title: string, source: string) => ({ title, source, sourceUrl: `https://${source}.test`, publishedAt: at });

test("a transfer needs two independent outlets", () => {
  expect(transferProof([art("Mohamed Salah joins Trabzonspor", "bbc")], ["Mohamed Salah"], now)).toBeNull();
  const proof = transferProof([art("Mohamed Salah joins Trabzonspor", "bbc"), art("Mohamed Salah joins Trabzonspor", "espn")], ["Mohamed Salah"], now);
  expect(proof?.club).toBe("Trabzonspor");
});
test("rumours never count as a transfer", () => {
  const rumour = [art("Could Mohamed Salah join Trabzonspor?", "bbc"), art("Mohamed Salah linked with Trabzonspor", "espn")];
  expect(transferProof(rumour, ["Mohamed Salah"], now)).toBeNull();
});
