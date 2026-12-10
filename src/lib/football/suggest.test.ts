import { describe, expect, test } from "bun:test";
import {
  LOCAL_ROWS,
  MAX_ROWS,
  clipHint,
  isFootballDescription,
  localSuggestions,
  matchRank,
  mergeSuggestions,
  nextCursor,
  parseFulltextIds,
  parseLabelHits,
  parseTerms,
  usableWeb,
  webSuggestions,
  type LocalPerson,
  type Suggestion,
} from "./suggest";

describe("matchRank", () => {
  test("the start of the whole name is the best match", () => {
    expect(matchRank("Mohamed Sal", "Mohamed Salah")).toBe(0);
    expect(matchRank("moh", "Mohamed Salah")).toBe(0);
    expect(matchRank("محمد ص", "محمد صلاح")).toBe(0);
  });

  test("the start of a later word is the next best, in any order", () => {
    expect(matchRank("salah", "Mohamed Salah")).toBe(1);
    expect(matchRank("صلاح", "محمد صلاح")).toBe(1);
    expect(matchRank("salah moh", "Mohamed Salah")).toBe(1);
  });

  test("a piece inside a word still matches, but last", () => {
    expect(matchRank("lah", "Mohamed Salah")).toBe(2);
    expect(matchRank("لاح", "محمد صلاح")).toBe(2);
  });

  test("accents, hamza, diacritics, ة/ه, ى/ي and case are ignored", () => {
    expect(matchRank("mbappe", "Kylian Mbappé")).toBe(1);
    expect(matchRank("KYLIAN MBAPPE", "Kylian Mbappé")).toBe(0);
    expect(matchRank("احمد", "أحمد حجازي")).toBe(0);
    expect(matchRank("مُحَمَّد", "محمد صلاح")).toBe(0);
    expect(matchRank("مصطفي", "مصطفى محمد")).toBe(0);
    expect(matchRank("فاطمه", "فاطمة")).toBe(0);
  });

  test("something that is not in the name does not match", () => {
    expect(matchRank("messi", "Mohamed Salah")).toBeNull();
    expect(matchRank("mohamed kane", "Mohamed Salah")).toBeNull();
    expect(matchRank("", "Mohamed Salah")).toBeNull();
    expect(matchRank("!!", "Mohamed Salah")).toBeNull();
    expect(matchRank("mo", "")).toBeNull();
  });

  test("a single letter only counts at the start of a word, never inside one", () => {
    expect(matchRank("s", "Mohamed Salah")).toBe(1);
    expect(matchRank("l", "Mohamed Salah")).toBeNull();
  });
});

const PEOPLE: LocalPerson[] = [
  { latinName: "Mohamed Salah", displayName: "محمد صلاح" },
  { latinName: "Salah Mejri", displayName: "صلاح مجري" },
  { latinName: "Lionel Messi", displayName: "ليونيل ميسي" },
  { latinName: "Thibaut Courtois", displayName: "تيبو كورتوا", role: "keeper" },
  { latinName: "Pep Guardiola", displayName: "بيب غوارديولا", role: "coach" },
  { latinName: "Xavi", displayName: "تشافي" },
  { latinName: "Pelé", displayName: "Pelé" },
];

describe("localSuggestions", () => {
  test("shows the Arabic name, with the Latin name as the second line and the duplicate key", () => {
    const [first] = localSuggestions("ميسي", PEOPLE);
    expect(first).toEqual({
      label: "ليونيل ميسي",
      hint: "Lionel Messi",
      source: "local",
      alt: "Lionel Messi",
    });
  });

  test("finds a player by either spelling of the name", () => {
    expect(localSuggestions("messi", PEOPLE).map((s) => s.label)).toEqual(["ليونيل ميسي"]);
    expect(localSuggestions("ليونيل", PEOPLE).map((s) => s.label)).toEqual(["ليونيل ميسي"]);
  });

  test("the name that starts with the text comes before one that only has it later, ties keep the list order", () => {
    expect(localSuggestions("salah", PEOPLE).map((s) => s.label)).toEqual([
      "صلاح مجري",
      "محمد صلاح",
    ]);
    expect(localSuggestions("صلاح", PEOPLE).map((s) => s.label)).toEqual([
      "صلاح مجري",
      "محمد صلاح",
    ]);
  });

  test("says when someone is a goalkeeper or a coach", () => {
    expect(localSuggestions("courtois", PEOPLE)[0]?.hint).toBe("حارس مرمى · Thibaut Courtois");
    expect(localSuggestions("guardiola", PEOPLE)[0]?.hint).toBe("مدرب · Pep Guardiola");
  });

  test("a player seen on this device carries the club that was seen", () => {
    const seen: LocalPerson[] = [
      { latinName: "Mohamed Salah", displayName: "محمد صلاح", club: "ليفربول" },
      ...PEOPLE,
    ];
    const rows = localSuggestions("salah", seen);
    expect(rows.find((s) => s.label === "محمد صلاح")?.hint).toBe("ليفربول · Mohamed Salah");
  });

  test("one row per person even when the same person is listed twice (the first listing wins)", () => {
    const seen: LocalPerson[] = [
      { latinName: "Mohamed Salah", displayName: "محمد صلاح", club: "ليفربول" },
      ...PEOPLE,
    ];
    expect(localSuggestions("محمد", seen).filter((s) => s.label === "محمد صلاح")).toHaveLength(1);
  });

  test("a name that is the same in both scripts has no second line", () => {
    expect(localSuggestions("pele", PEOPLE)[0]).toEqual({
      label: "Pelé",
      hint: null,
      source: "local",
    });
  });

  test("respects the limit and returns nothing when nothing matches", () => {
    const many: LocalPerson[] = Array.from({ length: 8 }, (_, i) => ({
      latinName: `Ali Player ${i}`,
      displayName: `علي لاعب ${i}`,
    }));
    expect(localSuggestions("ali", many, 3)).toHaveLength(3);
    expect(localSuggestions("ali", many)).toHaveLength(LOCAL_ROWS);
    expect(localSuggestions("zzzz", PEOPLE)).toEqual([]);
  });
});

describe("isFootballDescription", () => {
  test("accepts people, clubs and teams of association football, in English and Arabic", () => {
    for (const d of [
      "Egyptian footballer (born 1992)",
      "Brazilian former professional footballer",
      "Spanish football manager",
      "football club in Madrid",
      "American soccer player",
      "لاعب كرة قدم مصري",
      "مدرب كرة القدم إسباني",
      "نادي كرة قدم إسباني",
      "لاعب كرة قدم أمريكي",
    ]) {
      expect(isFootballDescription(d)).toBe(true);
    }
  });

  test("rejects other sports, other football codes, and everything else", () => {
    for (const d of [
      "American football player",
      "Canadian football quarterback",
      "Australian rules footballer",
      "Gaelic footballer",
      "rugby union player",
      "basketball player",
      "لاعب كرة قدم أمريكية",
      "لاعب كرة سلة",
      "ممثل مصري",
      "village in Egypt",
      "",
      null,
      undefined,
    ]) {
      expect(isFootballDescription(d)).toBe(false);
    }
  });
});

describe("clipHint", () => {
  test("keeps a short text, cuts a long one at a word with an ellipsis, nothing for empty", () => {
    expect(clipHint("Egyptian footballer")).toBe("Egyptian footballer");
    const long = clipHint(
      "Egyptian professional footballer who plays as a forward for a club and for the national team",
      40,
    );
    expect(long?.endsWith("…")).toBe(true);
    expect((long ?? "").length).toBeLessThanOrEqual(41);
    expect(long).toBe("Egyptian professional footballer who…");
    expect(clipHint("   ")).toBeNull();
    expect(clipHint(null)).toBeNull();
  });
});

describe("parsers", () => {
  test("parseLabelHits keeps valid items only", () => {
    const hits = parseLabelHits({
      search: [
        {
          id: "Q615",
          label: "ليونيل ميسي",
          description: "لاعب كرة قدم أرجنتيني",
          match: { type: "label", language: "en", text: "Lionel Messi" },
        },
        { id: "Q1", label: "", description: "x" },
        { id: "not-an-id", label: "Y" },
        { id: "Q9", label: "Z" },
        null,
      ],
    });
    expect(hits).toEqual([
      {
        qid: "Q615",
        label: "ليونيل ميسي",
        description: "لاعب كرة قدم أرجنتيني",
        matched: "Lionel Messi",
        matchedLanguage: "en",
      },
      { qid: "Q9", label: "Z", description: null, matched: null, matchedLanguage: null },
    ]);
    expect(parseLabelHits(null)).toEqual([]);
    expect(parseLabelHits({ search: "no" })).toEqual([]);
  });

  test("parseFulltextIds keeps item ids in order", () => {
    expect(
      parseFulltextIds({
        query: { search: [{ title: "Q615" }, { title: "Property:P1" }, { title: "Q42" }, {}] },
      }),
    ).toEqual(["Q615", "Q42"]);
    expect(parseFulltextIds({})).toEqual([]);
    expect(parseFulltextIds(undefined)).toEqual([]);
  });

  test("parseTerms prefers Arabic, falls back to English, skips unnamed items", () => {
    const terms = parseTerms({
      entities: {
        Q1: {
          labels: {
            ar: { language: "ar", value: "محمد صلاح" },
            en: { language: "en", value: "Mohamed Salah" },
          },
          descriptions: { ar: { value: "لاعب كرة قدم مصري" } },
        },
        Q2: {
          labels: { en: { language: "en", value: "Some Player" } },
          descriptions: { en: { value: "Ghanaian footballer" } },
        },
        Q3: { labels: {}, descriptions: {} },
        Q4: { missing: "" },
        bad: { labels: { ar: { value: "x" } } },
      },
    });
    expect(terms.get("Q1")).toEqual({ label: "محمد صلاح", description: "لاعب كرة قدم مصري" });
    expect(terms.get("Q2")).toEqual({ label: "Some Player", description: "Ghanaian footballer" });
    expect(terms.size).toBe(2);
    expect(parseTerms(null).size).toBe(0);
  });
});

describe("webSuggestions", () => {
  const hits = parseLabelHits({
    search: [
      {
        id: "Q1",
        label: "محمد صلاح",
        description: "لاعب كرة قدم مصري",
        match: { language: "en", text: "Mohamed Salah" },
      },
      { id: "Q2", label: "صلاح الدين", description: "سلطان أيوبي" },
      { id: "Q3", label: "صلاح عبد الله", description: "لاعب كرة قدم أمريكية" },
      {
        id: "Q4",
        label: "صلاح مجري",
        description: "لاعب كرة قدم تونسي",
        match: { language: "ar", text: "صلاح مجري" },
      },
      { id: "Q5", label: "بلا وصف" },
    ],
  });

  test("keeps football items only, remembers the other spelling, clips the description", () => {
    const rows = webSuggestions(hits, [], new Map());
    expect(rows.map((r) => r.qid)).toEqual(["Q1", "Q4"]);
    expect(rows[0]).toEqual({
      label: "محمد صلاح",
      hint: "لاعب كرة قدم مصري",
      source: "web",
      qid: "Q1",
      alt: "Mohamed Salah",
    });
    expect(rows[1]).toEqual({
      label: "صلاح مجري",
      hint: "لاعب كرة قدم تونسي",
      source: "web",
      qid: "Q4",
    });
  });

  test("adds footballers found by full text after them, never twice", () => {
    const terms = new Map([
      ["Q7", { label: "عمر مرموش", description: "لاعب كرة قدم مصري" }],
      ["Q1", { label: "محمد صلاح", description: "لاعب كرة قدم مصري" }],
    ]);
    const rows = webSuggestions(hits, ["Q1", "Q7", "Q8"], terms);
    expect(rows.map((r) => r.qid)).toEqual(["Q1", "Q4", "Q7"]);
  });

  test("caps the number of rows", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      qid: `Q${i + 100}`,
      label: `L${i}`,
      description: "footballer",
      matched: null,
      matchedLanguage: null,
    }));
    expect(webSuggestions(many, [], new Map())).toHaveLength(8);
  });
});

const row = (
  label: string,
  source: "local" | "web",
  extra: Partial<Suggestion> = {},
): Suggestion => ({ label, hint: null, source, ...extra });

describe("mergeSuggestions", () => {
  const local = ["a1", "a2", "a3", "a4", "a5", "a6"].map((l) => row(l, "local"));
  const web = ["w1", "w2", "w3"].map((l) => row(l, "web"));

  test("until the web answers only the first instant rows show, so nothing moves later", () => {
    expect(mergeSuggestions(local, [], false).map((r) => r.label)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
    ]);
    expect(LOCAL_ROWS).toBe(4);
  });

  test("rows of an earlier web answer that still fit stay while the next one loads, without the leftover instant rows", () => {
    expect(mergeSuggestions(local, [web[0] as Suggestion], false).map((r) => r.label)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "w1",
    ]);
  });

  test("when the web has answered its rows come before the leftover instant rows", () => {
    expect(mergeSuggestions(local, web, true).map((r) => r.label)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "w1",
      "w2",
    ]);
    expect(MAX_ROWS).toBe(6);
  });

  test("leftover instant rows fill the space when the web had little to add", () => {
    expect(mergeSuggestions(local, [web[0] as Suggestion], true).map((r) => r.label)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "w1",
      "a5",
    ]);
    expect(mergeSuggestions(local, [], true).map((r) => r.label)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "a5",
      "a6",
    ]);
  });

  test("the rows already on screen never change position when the web answer arrives", () => {
    const before = mergeSuggestions(local.slice(0, 3), [], false).map((r) => r.label);
    const after = mergeSuggestions(local.slice(0, 3), web, true).map((r) => r.label);
    expect(after.slice(0, before.length)).toEqual(before);
  });

  test("the same person from both lists shows once, matched by name or by the other spelling", () => {
    const mine = [row("ليونيل ميسي", "local", { alt: "Lionel Messi" })];
    const theirs = [
      row("ليونيل ميسي", "web", { qid: "Q615" }),
      row("Leo Messi", "web", { qid: "Q615", alt: "Lionel Messi" }),
      row("ميسي الصغير", "web", { qid: "Q9" }),
    ];
    expect(mergeSuggestions(mine, theirs, true).map((r) => r.label)).toEqual([
      "ليونيل ميسي",
      "ميسي الصغير",
    ]);
  });

  test("nothing at all gives an empty list", () => {
    expect(mergeSuggestions([], [], true)).toEqual([]);
    expect(mergeSuggestions([], [], false)).toEqual([]);
  });
});

describe("usableWeb", () => {
  const reply = {
    query: "mes",
    suggestions: [
      row("Lionel Messi", "web"),
      row("Mesut Özil", "web"),
      row("ميسي", "web", { alt: "Messi" }),
    ],
  };

  test("an answer for the text now typed is shown whole (it may have matched an alias)", () => {
    expect(usableWeb("mes", reply)).toHaveLength(3);
    expect(usableWeb(" mes ", reply)).toHaveLength(3);
  });

  test("an answer for earlier text keeps only the rows that still fit what is typed now", () => {
    expect(usableWeb("mess", reply).map((r) => r.label)).toEqual(["Lionel Messi", "ميسي"]);
    expect(usableWeb("xyz", reply)).toEqual([]);
  });

  test("no answer yet gives nothing", () => {
    expect(usableWeb("mes", null)).toEqual([]);
    expect(usableWeb("mes", undefined)).toEqual([]);
  });
});

describe("nextCursor", () => {
  test("down starts at the first row and wraps from the last to the first", () => {
    expect(nextCursor(-1, "ArrowDown", 3)).toBe(0);
    expect(nextCursor(0, "ArrowDown", 3)).toBe(1);
    expect(nextCursor(2, "ArrowDown", 3)).toBe(0);
  });

  test("up starts at the last row and wraps from the first to the last", () => {
    expect(nextCursor(-1, "ArrowUp", 3)).toBe(2);
    expect(nextCursor(2, "ArrowUp", 3)).toBe(1);
    expect(nextCursor(0, "ArrowUp", 3)).toBe(2);
  });

  test("with no rows nothing is highlighted", () => {
    expect(nextCursor(0, "ArrowDown", 0)).toBe(-1);
    expect(nextCursor(-1, "ArrowUp", 0)).toBe(-1);
  });
});
