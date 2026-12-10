import { beforeEach, describe, expect, test } from "bun:test";
import { cacheDrop } from "./cache.server";
import { suggest, type SuggestLoaders } from "./suggest.server";

const labelAnswer = {
  search: [
    {
      id: "Q1",
      label: "محمد صلاح",
      description: "لاعب كرة قدم مصري",
      match: { type: "alias", language: "en", text: "Mohamed Salah" },
    },
    { id: "Q2", label: "صلاح الدين الأيوبي", description: "سلطان أيوبي" },
    {
      id: "Q3",
      label: "صلاح مجري",
      description: "لاعب كرة قدم تونسي",
      match: { type: "label", language: "ar", text: "صلاح مجري" },
    },
  ],
};
const fulltextAnswer = { query: { search: [{ title: "Q1" }, { title: "Q4" }] } };
const termsAnswer = {
  entities: {
    Q4: {
      labels: { ar: { language: "ar", value: "صلاح محسن" } },
      descriptions: { ar: { language: "ar", value: "لاعب كرة قدم مصري" } },
    },
  },
};

interface Calls {
  labels: [string, string][];
  fulltext: string[];
  terms: string[][];
}

function fakes(over: Partial<SuggestLoaders> = {}): { loaders: SuggestLoaders; calls: Calls } {
  const calls: Calls = { labels: [], fulltext: [], terms: [] };
  const loaders: SuggestLoaders = {
    labels: async (text, language) => {
      calls.labels.push([text, language]);
      return labelAnswer;
    },
    fulltext: async (terms) => {
      calls.fulltext.push(terms);
      return fulltextAnswer;
    },
    terms: async (ids) => {
      calls.terms.push(ids);
      return termsAnswer;
    },
    ...over,
  };
  return { loaders, calls };
}

beforeEach(() => cacheDrop("suggest:"));

describe("suggest", () => {
  test("label hits that mean football come first, then footballers found by full text", async () => {
    const { loaders, calls } = fakes();
    const reply = await suggest("صلاح", loaders);
    expect(reply.query).toBe("صلاح");
    expect(reply.suggestions.map((s) => s.qid)).toEqual(["Q1", "Q3", "Q4"]);
    expect(reply.suggestions[0]).toMatchObject({
      label: "محمد صلاح",
      hint: "لاعب كرة قدم مصري",
      source: "web",
      alt: "Mohamed Salah",
    });
    // Q1 was already in the label hits, so only the new one is looked up.
    expect(calls.terms).toEqual([["Q4"]]);
  });

  test("an Arabic text is searched in Arabic, a Latin one in English", async () => {
    const a = fakes();
    await suggest("صلاح", a.loaders);
    expect(a.calls.labels).toEqual([["صلاح", "ar"]]);
    const b = fakes();
    await suggest("salah", b.loaders);
    expect(b.calls.labels).toEqual([["salah", "en"]]);
  });

  test("search operators in the text never reach the full-text search", async () => {
    const { loaders, calls } = fakes();
    await suggest('salah haswbstatement:P106=Q5 "x" -y', loaders);
    expect(calls.fulltext).toHaveLength(1);
    expect(calls.fulltext[0]).not.toMatch(/[:="\-]/);
    expect(calls.labels[0]?.[0]).not.toMatch(/[:="]/);
  });

  test("a text that is too short asks nobody", async () => {
    const { loaders, calls } = fakes();
    expect((await suggest("a", loaders)).suggestions).toEqual([]);
    expect((await suggest("  ", loaders)).suggestions).toEqual([]);
    expect(calls.labels.length + calls.fulltext.length + calls.terms.length).toBe(0);
  });

  test("the same text again (any case, accents or spacing) is answered from memory", async () => {
    const { loaders, calls } = fakes();
    await suggest("Mbappé", loaders);
    await suggest("mbappe", loaders);
    await suggest("  MBAPPÉ ", loaders);
    expect(calls.labels).toHaveLength(1);
  });

  test("when the full-text search fails the label hits still answer", async () => {
    const { loaders } = fakes({ fulltext: async () => Promise.reject(new Error("wikidata_503")) });
    const reply = await suggest("صلاح", loaders);
    expect(reply.suggestions.map((s) => s.qid)).toEqual(["Q1", "Q3"]);
  });

  test("when the label search fails the full-text footballers still answer", async () => {
    const { loaders } = fakes({ labels: async () => Promise.reject(new Error("wikidata_429")) });
    const reply = await suggest("صلاح", loaders);
    expect(reply.suggestions.map((s) => s.qid)).toEqual(["Q4"]);
  });

  test("when the term lookup fails the other rows are kept", async () => {
    const { loaders } = fakes({ terms: async () => Promise.reject(new Error("timeout")) });
    const reply = await suggest("صلاح", loaders);
    expect(reply.suggestions.map((s) => s.qid)).toEqual(["Q1", "Q3"]);
  });

  test("when everything fails the answer is empty and the failure is not remembered", async () => {
    const down: Partial<SuggestLoaders> = {
      labels: async () => Promise.reject(new Error("wikidata_503")),
      fulltext: async () => Promise.reject(new Error("wikidata_503")),
    };
    const first = fakes(down);
    expect((await suggest("kvara", first.loaders)).suggestions).toEqual([]);
    const second = fakes();
    expect((await suggest("kvara", second.loaders)).suggestions.length).toBeGreaterThan(0);
    expect(second.calls.labels).toHaveLength(1);
  });

  test("an answer with nothing in it is remembered, so a text nobody matches is not asked again", async () => {
    const empty: Partial<SuggestLoaders> = {
      labels: async () => ({ search: [] }),
      fulltext: async () => ({ query: { search: [] } }),
    };
    const first = fakes(empty);
    expect((await suggest("qqqq", first.loaders)).suggestions).toEqual([]);
    const second = fakes();
    expect((await suggest("qqqq", second.loaders)).suggestions).toEqual([]);
    expect(second.calls.labels).toHaveLength(0);
  });
});
