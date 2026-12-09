import { describe, expect, test } from "bun:test";
import {
  birthNameOf,
  extractExtras,
  honourLabel,
  honoursOf,
  nicknamesOf,
  safeWebsite,
  secondHopIds,
  socialLinks,
  weightKgOf,
  type WdEntities,
  type WdEntity,
  type WdSnak,
  type WdStatement,
} from "./wikidata-extras";

/** Builders for the JSON shapes `wbgetentities` returns. */
const item = (id: string): WdSnak => ({ datavalue: { value: { id, "entity-type": "item" } } });
const text = (value: string): WdSnak => ({ datavalue: { value } });
const mono = (value: string, language: string): WdSnak => ({
  datavalue: { value: { text: value, language } },
});
const quantity = (amount: string, unit: string): WdSnak => ({
  datavalue: { value: { amount, unit: `http://www.wikidata.org/entity/${unit}` } },
});
const when = (year: number): WdSnak => ({
  datavalue: { value: { time: `+${year}-00-00T00:00:00Z`, precision: 9 } },
});
const statement = (mainsnak: WdSnak, more: Partial<WdStatement> = {}): WdStatement => ({
  mainsnak,
  rank: "normal",
  ...more,
});
const entity = (
  claims: Record<string, WdStatement[]>,
  labels: Record<string, string> = {},
): WdEntity => ({
  claims,
  labels: Object.fromEntries(Object.entries(labels).map(([lang, value]) => [lang, { value }])),
});

describe("social accounts", () => {
  test("official accounts become links to fixed hosts, one per service", () => {
    const player = entity({
      P2002: [statement(text("mosalah"))],
      P2003: [statement(text("mosalah"))],
      P2013: [statement(text("MoSalah"))],
      P7085: [statement(text("@mosalah"))],
      P2397: [statement(text("UC123456789012345678901a"))],
      P856: [statement(text("https://www.example.com/en/"))],
    });
    expect(socialLinks(player).map((link) => [link.kind, link.url, link.handle])).toEqual([
      ["x", "https://x.com/mosalah", "@mosalah"],
      ["instagram", "https://www.instagram.com/mosalah/", "@mosalah"],
      ["facebook", "https://www.facebook.com/MoSalah", "MoSalah"],
      ["tiktok", "https://www.tiktok.com/@mosalah", "@mosalah"],
      ["youtube", "https://www.youtube.com/channel/UC123456789012345678901a", "YouTube"],
      ["website", "https://www.example.com/en/", "example.com"],
    ]);
  });

  test("a name that is not shaped like an account name never becomes a link", () => {
    const player = entity({
      P2002: [
        statement(text("evil/../x")),
        statement(text("has space")),
        statement(text("waytoolongusername123")),
      ],
      P2003: [
        statement(text("a/b")),
        statement(text("javascript:alert(1)")),
        statement(text("x".repeat(31))),
      ],
      P2013: [statement(text("abc")), statement(text("a?b=c&d"))],
      P7085: [statement(text("<script>"))],
      P2397: [statement(text("not-a-channel-id"))],
    });
    expect(socialLinks(player)).toEqual([]);
  });

  test("the first usable statement wins, preferred before normal, deprecated never", () => {
    const player = entity({
      P2002: [
        statement(text("old_name"), { rank: "deprecated" }),
        statement(text("normal_name")),
        statement(text("preferred_name"), { rank: "preferred" }),
      ],
      P2003: [statement(text("bad name!")), statement(text("good.name"))],
    });
    expect(socialLinks(player).map((link) => link.url)).toEqual([
      "https://x.com/preferred_name",
      "https://www.instagram.com/good.name/",
    ]);
  });

  test("websites: http and https only, a real host, no login, bounded length", () => {
    expect(safeWebsite("https://www.example.com/path?x=1")).toEqual({
      url: "https://www.example.com/path?x=1",
      host: "example.com",
    });
    expect(safeWebsite("http://example.org")?.host).toBe("example.org");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://example.com",
      "https://user:pw@example.com",
      "https://localhost",
      "not a url",
      "",
      null,
      `https://example.com/${"a".repeat(200)}`,
    ]) {
      expect(safeWebsite(bad)).toBeNull();
    }
  });
});

describe("names, weight and nicknames", () => {
  test("nicknames: Arabic first, no repeats, sensible length, at most three", () => {
    const player = entity({
      P1449: [
        statement(mono("The Egyptian King", "en")),
        statement(mono("الملك المصري", "ar")),
        statement(mono("the egyptian king", "en")),
        statement(mono("x", "en")),
        statement(mono("a".repeat(40), "en")),
        statement(mono("Mo", "en")),
        statement(mono("Pharaoh", "en")),
      ],
    });
    expect(nicknamesOf(player)).toEqual(["الملك المصري", "The Egyptian King", "Mo"]);
    expect(nicknamesOf(entity({}))).toEqual([]);
  });

  test("birth name: Arabic before Latin; a single word is not a full name", () => {
    expect(
      birthNameOf(
        entity({
          P1477: [
            statement(mono("Mohamed Salah Ghaly", "en")),
            statement(mono("محمد صلاح غالي", "ar")),
          ],
        }),
      ),
    ).toBe("محمد صلاح غالي");
    expect(birthNameOf(entity({ P1477: [statement(mono("Pelé", "pt"))] }))).toBeNull();
    expect(birthNameOf(entity({}))).toBeNull();
  });

  test("weight in kilograms, grams or pounds, and nothing a footballer cannot weigh", () => {
    expect(weightKgOf(entity({ P2067: [statement(quantity("+71", "Q11570"))] }))).toBe(71);
    expect(weightKgOf(entity({ P2067: [statement(quantity("+71500", "Q41803"))] }))).toBe(72);
    expect(weightKgOf(entity({ P2067: [statement(quantity("+165", "Q100995"))] }))).toBe(75);
    expect(weightKgOf(entity({ P2067: [statement(quantity("+7", "Q11570"))] }))).toBeNull();
    expect(weightKgOf(entity({ P2067: [statement(quantity("+700", "Q11570"))] }))).toBeNull();
    expect(weightKgOf(entity({ P2067: [statement(quantity("+71", "Q999"))] }))).toBeNull(); // an unknown unit is not guessed
    expect(weightKgOf(entity({ P2067: [statement(text("heavy"))] }))).toBeNull();
    expect(weightKgOf(entity({}))).toBeNull();
  });
});

describe("honours", () => {
  const entities: WdEntities = {
    Q1: entity({}, { ar: "الكرة الذهبية" }),
    Q2: entity({}, { ar: "الدوري الإسباني", en: "La Liga" }),
    Q3: entity({}, { en: "Only English Cup" }),
  };

  test("grouped by name with their years, oldest first, repeats merged", () => {
    const player = entity({
      P166: [
        statement(item("Q1"), { qualifiers: { P585: [when(2021)] } }),
        statement(item("Q1"), { qualifiers: { P585: [when(2019), when(2019)] } }),
        statement(item("Q2")),
        statement(item("Q3"), { qualifiers: { P585: [when(2018)] } }),
        statement(item("Q9")), // no label downloaded: skipped
      ],
    });
    expect(honoursOf(player, entities)).toEqual([
      { name: "الكرة الذهبية", years: [2019, 2021] },
      { name: "الدوري الإسباني", years: [] },
      { name: "Only English Cup", years: [2018] },
    ]);
  });

  test("deprecated statements and impossible years are ignored", () => {
    const player = entity({
      P166: [
        statement(item("Q1"), { rank: "deprecated", qualifiers: { P585: [when(2020)] } }),
        statement(item("Q2"), {
          qualifiers: { P585: [when(1500), when(2200), { datavalue: { value: "x" } }] },
        }),
      ],
    });
    expect(honoursOf(player, entities)).toEqual([{ name: "الدوري الإسباني", years: [] }]);
  });

  test("labels: no years, a few years, and a long list summarised", () => {
    expect(honourLabel({ name: "كأس", years: [] })).toBe("كأس");
    expect(honourLabel({ name: "الكرة الذهبية", years: [2019] })).toBe("الكرة الذهبية (2019)");
    expect(honourLabel({ name: "الكرة الذهبية", years: [2019, 2021] })).toBe(
      "الكرة الذهبية (2019، 2021)",
    );
    expect(honourLabel({ name: "الدوري", years: [2009, 2010, 2011, 2012, 2013, 2014, 2015] })).toBe(
      "الدوري (7 مرات: 2009–2015)",
    );
  });
});

describe("everything together", () => {
  const entities: WdEntities = {
    Q500: entity({ P17: [statement(item("Q79"))] }, { ar: "طنطا", en: "Tanta" }),
    Q79: entity({}, { ar: "مصر", en: "Egypt" }),
    Q900: entity({ P118: [statement(item("Q9448"))] }, { ar: "ليفربول", en: "Liverpool F.C." }),
    Q413a: entity({}, { ar: "مهاجم" }),
    Q413b: entity({}, { en: "winger" }),
  };
  const player = entity({
    P19: [statement(item("Q500"))],
    P413: [statement(item("Q413a")), statement(item("Q413b")), statement(item("Q413a"))],
    P2067: [statement(quantity("+71", "Q11570"))],
    P21: [statement(item("Q6581097"))],
  });

  test("the second hop asks only for what is missing: the birth country and the league", () => {
    expect(secondHopIds(player, entities, "Q900")).toEqual(["Q9448"]);
    expect(
      secondHopIds(
        player,
        { ...entities, Q9448: entity({}, { ar: "الدوري الإنجليزي الممتاز" }) },
        "Q900",
      ),
    ).toEqual([]);
    expect(secondHopIds(player, { Q500: entity({ P17: [statement(item("Q79"))] }) }, null)).toEqual(
      ["Q79"],
    );
    expect(secondHopIds(entity({}), {}, null)).toEqual([]);
  });

  test("birth place with its country, league, positions without repeats, weight, not female", () => {
    const all: WdEntities = { ...entities, Q9448: entity({}, { ar: "الدوري الإنجليزي الممتاز" }) };
    expect(extractExtras(player, all, "Q900")).toMatchObject({
      birthPlace: "طنطا، مصر",
      league: "الدوري الإنجليزي الممتاز",
      positions: ["مهاجم", "winger"],
      weightKg: 71,
      female: false,
      nicknames: [],
      socials: [],
      honours: [],
      birthName: null,
    });
  });

  test("a country-level birth place is not repeated, and a missing item gives null, not a crash", () => {
    const country = entity({ P19: [statement(item("Q79"))] });
    expect(extractExtras(country, { Q79: entity({}, { ar: "مصر" }) }, null).birthPlace).toBe("مصر");
    const missing = extractExtras(entity({ P19: [statement(item("Q404"))] }), {}, "Q405");
    expect(missing).toMatchObject({ birthPlace: null, league: null, positions: [] });
  });

  test("the woman footballer is recognised, so the Arabic summary can use the feminine forms", () => {
    expect(extractExtras(entity({ P21: [statement(item("Q6581072"))] }), {}, null).female).toBe(
      true,
    );
  });
});
