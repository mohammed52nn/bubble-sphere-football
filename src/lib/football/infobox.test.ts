import { describe, expect, test } from "bun:test";
import {
  firstLink,
  infoboxParams,
  isSeniorTeam,
  parseCount,
  parseDate,
  parseHeightCm,
  parseInfobox,
  parseYears,
  plain,
  seniorNational,
  splitTop,
  wikitextOf,
} from "./infobox";

/**
 * Shaped like the lead section of an English Wikipedia football biography (comments, references with
 * pipes inside, nested templates, loan rows, an open final row). The player and all numbers are invented.
 */
const ARTICLE = `{{Short description|Egyptian footballer (born 1996)}}
{{Use dmy dates|date=March 2025}}
{{Infobox football biography
| name = Omar Nasser
| image = Example.jpg
| caption = Nasser in 2023 <!-- a | pipe inside a comment -->
| fullname = Omar Nasser Hassan Al-Sayed<ref name="squad">{{cite web |url=https://example.org/list.pdf |title=Squad list |publisher=Example | page=3}}</ref>
| birth_date = {{birth date and age|df=y|1996|3|9}}
| birth_place = [[Tanta]], [[Gharbia Governorate|Gharbia]], Egypt
| height = {{height|m=1.78}}
| position = [[Right winger]], [[Forward (association football)|forward]]
| currentclub = [[Liverpool F.C.|Liverpool]]
| clubnumber = 11
| youthyears1 = 2005–2006
| youthclubs1 = Example Youth
| years1 = 2014–2016
| clubs1 = [[Al Ahly SC|Al Ahly]]
| caps1 = 38
| goals1 = 11
| years2 = 2016–2018
| clubs2 = [[FC Basel|Basel]]
| caps2 = 47
| goals2 = 9
| years3 = 2017
| clubs3 = → [[ACF Fiorentina|Fiorentina]] (loan)
| caps3 = 6
| goals3 = 2
| years4 = 2018–
| clubs4 = [[Liverpool F.C.|Liverpool]]
| caps4 = 254
| goals4 = 155
| totalcaps = 345
| totalgoals = 177
| nationalyears1 = 2012–2013
| nationalteam1 = [[Egypt national under-20 football team|Egypt U20]]
| nationalcaps1 = 15
| nationalgoals1 = 4
| nationalyears2 = 2014–
| nationalteam2 = [[Egypt national football team|Egypt]]
| nationalcaps2 = 100
| nationalgoals2 = 58
| nickname = The Pharaoh<ref>Smith | 2019</ref>, ''Abu Ali''
| pcupdate = 17 May 2025
| ntupdate = 18 November 2025
}}
'''Omar Nasser''' (born 9 March 1996) is an Egyptian professional footballer.`;

describe("the whole infobox", () => {
  const facts = parseInfobox(ARTICLE);

  test("identity: full name without its reference, birth, place, height, position", () => {
    expect(facts?.fullName).toBe("Omar Nasser Hassan Al-Sayed");
    expect(facts?.birthDate).toBe("1996-03-09");
    expect(facts?.deathDate).toBeNull();
    expect(facts?.birthPlace).toBe("Tanta, Gharbia, Egypt");
    expect(facts?.heightCm).toBe(178);
    expect(facts?.position).toBe("Right winger, forward");
  });

  test("current club (with its article) and shirt number", () => {
    expect(facts?.currentClub).toEqual({ name: "Liverpool", article: "Liverpool F.C." });
    expect(facts?.shirtNumber).toBe(11);
  });

  test("nicknames: a pipe inside a reference does not cut the value", () => {
    expect(facts?.nicknames).toEqual(["The Pharaoh", "Abu Ali"]);
  });

  test("senior clubs in order with years, loans, appearances and goals; youth rows are ignored", () => {
    expect(facts?.clubs).toEqual([
      {
        name: "Al Ahly",
        article: "Al Ahly SC",
        from: 2014,
        to: 2016,
        open: false,
        loan: false,
        caps: 38,
        goals: 11,
      },
      {
        name: "Basel",
        article: "FC Basel",
        from: 2016,
        to: 2018,
        open: false,
        loan: false,
        caps: 47,
        goals: 9,
      },
      {
        name: "Fiorentina",
        article: "ACF Fiorentina",
        from: 2017,
        to: 2017,
        open: false,
        loan: true,
        caps: 6,
        goals: 2,
      },
      {
        name: "Liverpool",
        article: "Liverpool F.C.",
        from: 2018,
        to: null,
        open: true,
        loan: false,
        caps: 254,
        goals: 155,
      },
    ]);
  });

  test("national rows, and the senior one is told apart from the under-20 side", () => {
    expect(facts?.national.map((row) => row.name)).toEqual(["Egypt U20", "Egypt"]);
    expect(seniorNational(facts!)).toMatchObject({
      name: "Egypt",
      caps: 100,
      goals: 58,
      open: true,
    });
  });
});

describe("articles without a football infobox", () => {
  test("no infobox, another kind of infobox, empty and non-text input all give null", () => {
    expect(parseInfobox("Just a paragraph about a footballer.")).toBeNull();
    expect(parseInfobox("{{Infobox basketball biography\n| name = X\n}}")).toBeNull();
    expect(parseInfobox("")).toBeNull();
    expect(parseInfobox(undefined as unknown as string)).toBeNull();
    expect(parseInfobox(42 as unknown as string)).toBeNull();
  });

  test("the other names of the same infobox are accepted, in any case", () => {
    for (const name of [
      "Infobox footballer",
      "infobox football player",
      "Infobox_football_biography",
      "INFOBOX SOCCER PLAYER",
    ]) {
      expect(parseInfobox(`{{${name}\n| fullname = Sami Example Person\n}}`)?.fullName).toBe(
        "Sami Example Person",
      );
    }
  });

  test("an infobox with only a name has every fact empty, never invented", () => {
    expect(parseInfobox("{{Infobox football biography\n| name = Sami\n}}")).toEqual({
      fullName: null,
      birthDate: null,
      deathDate: null,
      birthPlace: null,
      heightCm: null,
      position: null,
      currentClub: null,
      shirtNumber: null,
      nicknames: [],
      clubs: [],
      national: [],
    });
  });
});

describe("hostile wikitext", () => {
  test("an infobox that never closes is read up to the end, without a hang or a throw", () => {
    const facts = parseInfobox(
      "{{Infobox football biography\n| fullname = Sami Example Person\n| height = {{height|m=1.80\n",
    );
    expect(facts?.fullName).toBe("Sami Example Person");
  });

  test("stray braces, brackets and tags in values do not leak into the facts", () => {
    const facts = parseInfobox(
      "{{Infobox football biography\n| fullname = Sami [ Example ] <b>Person</b> {\n| position = [[Midfielder\n}}",
    );
    expect(facts?.fullName).toBe("Sami Example Person");
    expect(facts?.position).toBe("Midfielder");
  });

  test("a closing brace pair ends the infobox: what follows it is not read as a parameter", () => {
    const facts = parseInfobox(
      "{{Infobox football biography\n| fullname = Sami Example Person\n}} stray }} text\n| height = 1.80 m",
    );
    expect(facts?.fullName).toBe("Sami Example Person");
    expect(facts?.heightCm).toBeNull();
  });

  test("very long input is bounded and fast", () => {
    const started = Date.now();
    const filler = "<ref>unclosed ".repeat(5000);
    parseInfobox(`${filler}{{Infobox football biography\n| fullname = Sami Example Person\n}}`);
    parseInfobox("{{".repeat(60_000));
    parseInfobox(`{{Infobox football biography\n${"| caps1 = 1\n".repeat(20_000)}}}`);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test("the first of a repeated parameter wins and parameter names ignore case, spaces and underscores", () => {
    const params = infoboxParams(
      "{{Infobox football biography\n| Birth_Date = 1990\n| birth date = 1991\n| Current Club = X\n}}",
    );
    expect(params?.get("birthdate")).toBe("1990");
    expect(params?.get("currentclub")).toBe("X");
  });

  test("a parameter with no name or a link where the name should be is skipped", () => {
    const params = infoboxParams(
      "{{Infobox football biography\n| just text\n| [[a=b]] = x\n| name = ok\n}}",
    );
    expect([...(params?.keys() ?? [])]).toEqual(["name"]);
  });
});

describe("splitTop", () => {
  test("splits only on pipes outside templates and links", () => {
    expect(splitTop("a|{{t|x|y}}|[[p|q]]|b")).toEqual(["a", "{{t|x|y}}", "[[p|q]]", "b"]);
    expect(splitTop("no pipes")).toEqual(["no pipes"]);
    expect(splitTop("")).toEqual([""]);
    expect(splitTop("a|}}|b")).toEqual(["a", "}}", "b"]); // an unmatched close never goes negative
  });
});

describe("plain text", () => {
  test("links, references, comments, entities and markup are removed", () => {
    expect(plain("[[Gharbia Governorate|Gharbia]], [[Egypt]]")).toBe("Gharbia, Egypt");
    expect(plain("[[Foo#Bar]]")).toBe("Foo");
    expect(plain("Text<ref name=a>x | y</ref><ref name=b />end")).toBe("Textend");
    expect(plain("a <!-- hidden --> b")).toBe("a b");
    expect(plain("Barcelona&nbsp;B &amp; C &#8211; D")).toBe("Barcelona B & C – D");
    expect(plain("'''bold''' and ''italic''")).toBe("bold and italic");
    expect(plain("[https://example.org a site] and [https://example.org]")).toBe("a site and");
    expect(plain("[[File:Flag.svg|20px]] Egypt")).toBe("Egypt");
  });

  test("known templates give their text, flags and footnotes vanish, unknown ones are dropped", () => {
    expect(plain("{{nowrap|2010–2012}}")).toBe("2010–2012");
    expect(plain("{{flagicon|EGY}} Egypt")).toBe("Egypt");
    expect(plain("12{{efn|a note}}")).toBe("12");
    expect(plain("{{lang|ar|محمد}}")).toBe("محمد");
    expect(plain("{{abbr|FW|Forward}}")).toBe("FW");
    expect(plain("{{unknown template|x}}kept")).toBe("kept");
    expect(plain("{{#if:a|b}}ok")).toBe("ok");
    expect(plain("{{plainlist|\n* One\n* Two\n}}")).toBe("One\nTwo");
    expect(plain("{{ubl|One|Two}}")).toBe("One\nTwo");
    expect(plain("a<br />b<br>c")).toBe("a\nb\nc");
    expect(plain("2010{{ndash}}2012")).toBe("2010–2012");
  });

  test("templates inside templates are resolved from the inside out", () => {
    expect(plain("{{nowrap|{{small|(loan)}}}}")).toBe("(loan)");
    expect(plain("{{nowrap|[[Real Madrid CF|Real Madrid]]}}")).toBe("Real Madrid");
  });
});

describe("firstLink", () => {
  test("gives the article and what the link shows", () => {
    expect(firstLink("→ [[ACF Fiorentina|Fiorentina]] (loan)")).toEqual({
      article: "ACF Fiorentina",
      label: "Fiorentina",
    });
    expect(firstLink("[[Liverpool F.C.]]")).toEqual({
      article: "Liverpool F.C.",
      label: "Liverpool F.C.",
    });
    expect(firstLink("[[Foo_Bar#Section|text]]")).toEqual({ article: "Foo Bar", label: "text" });
    expect(firstLink("{{flagicon|ESP}} [[Real Madrid CF|Real Madrid]]")).toEqual({
      article: "Real Madrid CF",
      label: "Real Madrid",
    });
  });

  test("no link, a file link or a reference link gives null", () => {
    expect(firstLink("plain text")).toBeNull();
    expect(firstLink("[[File:Flag.svg|20px]]")).toBeNull();
    expect(firstLink("<ref>[[Hidden]]</ref>")).toBeNull();
  });
});

describe("dates", () => {
  test("every common way of writing a birth date gives the same ISO text", () => {
    expect(parseDate("1996-03-09")).toBe("1996-03-09");
    expect(parseDate("9 March 1996")).toBe("1996-03-09");
    expect(parseDate("9th March 1996 (age 29)")).toBe("1996-03-09");
    expect(parseDate("March 9, 1996")).toBe("1996-03-09");
    expect(parseDate("Mar 9, 1996")).toBe("1996-03-09");
  });

  test("partial dates keep what is known and use 00 for the rest, like Wikidata does", () => {
    expect(parseDate("March 1996")).toBe("1996-03-00");
    expect(parseDate("1996")).toBe("1996-00-00");
    expect(parseDate("1996-00-00")).toBe("1996-00-00");
  });

  test("nonsense is not a date", () => {
    for (const bad of [
      "",
      "unknown",
      "31 Smarch 1996",
      "1066",
      "9999",
      null,
      undefined,
      "13/13/13",
    ]) {
      expect(parseDate(bad as string)).toBeNull();
    }
  });

  test("date templates in the infobox, with their format flags and the death-date order", () => {
    const read = (fields: string) => parseInfobox(`{{Infobox football biography\n${fields}\n}}`);
    expect(read("| birth_date = {{birth date|1990|06|15|df=y}}")?.birthDate).toBe("1990-06-15");
    expect(read("| birth_date = {{Birth date and age2|2026|12|8|1990|6|15}}")?.birthDate).toBe(
      "1990-06-15",
    );
    expect(read("| birth_date = {{birth year and age|1990}}")?.birthDate).toBe("1990-00-00");
    expect(read("| birth_date = {{birth year and age|1990|6}}")?.birthDate).toBe("1990-06-00");
    expect(read("| death_date = {{death date and age|2020|11|25|1960|10|30}}")?.deathDate).toBe(
      "2020-11-25",
    );
    expect(read("| birth_date = 15 June 1990 (age 36)")?.birthDate).toBe("1990-06-15");
  });
});

describe("heights", () => {
  test("metres, centimetres, feet and inches, and the Arabic units used in the app", () => {
    expect(parseHeightCm("1.78 m")).toBe(178);
    expect(parseHeightCm("1.78 m (5 ft 10 in)")).toBe(178);
    expect(parseHeightCm("1,78 m")).toBe(178);
    expect(parseHeightCm("178 cm")).toBe(178);
    expect(parseHeightCm("5 ft 10 in")).toBe(178);
    expect(parseHeightCm("6 ft 2 in")).toBe(188);
    expect(parseHeightCm("6 ft")).toBe(183);
    expect(parseHeightCm("178 سم")).toBe(178);
    expect(parseHeightCm("1.78 م")).toBe(178);
  });

  test("text without a unit is not guessed", () => {
    for (const bad of ["178", "tall", "", null, undefined, "5 months"])
      expect(parseHeightCm(bad as string)).toBeNull();
  });

  test("height templates, with the inches kept", () => {
    const read = (value: string) =>
      parseInfobox(`{{Infobox football biography\n| height = ${value}\n}}`)?.heightCm;
    expect(read("{{height|m=1.78}}")).toBe(178);
    expect(read("{{height|ft=5|in=10}}")).toBe(178);
    expect(read("{{height|cm=181}}")).toBe(181);
    expect(read("{{convert|1.80|m|ftin}}")).toBe(180);
    expect(read("{{convert|5|ft|9|in|cm}}")).toBe(175);
    expect(read("{{height}}")).toBeNull();
  });
});

describe("counts and years", () => {
  test("appearances and goals are whole numbers, anything else is unknown", () => {
    expect(parseCount("254")).toBe(254);
    expect(parseCount("1,234")).toBe(1234);
    expect(parseCount("0")).toBe(0);
    for (const bad of ["", "—", "?", "n/a", null, undefined])
      expect(parseCount(bad as string)).toBeNull();
  });

  test("years: ranges, one year, open stays, two-digit endings and the turn of a century", () => {
    expect(parseYears("2010–2012")).toEqual({ from: 2010, to: 2012, open: false });
    expect(parseYears("2010-2012")).toEqual({ from: 2010, to: 2012, open: false });
    expect(parseYears("2017")).toEqual({ from: 2017, to: 2017, open: false });
    expect(parseYears("2017–")).toEqual({ from: 2017, to: null, open: true });
    expect(parseYears("2017–present")).toEqual({ from: 2017, to: null, open: true });
    expect(parseYears("1998–99")).toEqual({ from: 1998, to: 1999, open: false });
    expect(parseYears("1999–00")).toEqual({ from: 1999, to: 2000, open: false });
    expect(parseYears("2015 (loan)")).toEqual({ from: 2015, to: 2015, open: false });
    for (const bad of ["", "—", "unknown", null, undefined])
      expect(parseYears(bad as string)).toBeNull();
  });
});

describe("rows", () => {
  const rows = (fields: string) => parseInfobox(`{{Infobox football biography\n${fields}\n}}`);

  test("a club without a link keeps its text; loans are found by the arrow or by the word", () => {
    const facts = rows(
      "| clubs1 = Plain Club\n| years1 = 2010–2011\n| clubs2 = → Loan Town (loan)\n| years2 = 2011\n| clubs3 = [[Some FC]] (on loan from [[Other FC]])\n| years3 = 2012",
    );
    expect(facts?.clubs.map((row) => [row.name, row.article, row.loan])).toEqual([
      ["Plain Club", null, false],
      ["Loan Town", null, true],
      ["Some FC", "Some FC", true],
    ]);
  });

  test("total rows are not clubs; missing or dashed numbers are null, a row with no club is skipped", () => {
    const facts = rows(
      "| clubs1 = [[A FC|A]]\n| years1 = 2010–2011\n| caps1 =\n| goals1 = —\n| years2 = 2011–2012\n| clubs3 = Career total\n| caps3 = 99",
    );
    expect(facts?.clubs).toEqual([
      {
        name: "A",
        article: "A FC",
        from: 2010,
        to: 2011,
        open: false,
        loan: false,
        caps: null,
        goals: null,
      },
    ]);
  });

  test("a gap in the numbering does not stop the reading", () => {
    const facts = rows(
      "| clubs1 = [[A FC|A]]\n| years1 = 2010–2011\n| clubs4 = [[B FC|B]]\n| years4 = 2012–",
    );
    expect(facts?.clubs.map((row) => row.name)).toEqual(["A", "B"]);
  });

  test("the current club is empty for a free agent or a retired player", () => {
    expect(
      rows("| currentclub = [[Free agent (association football)|Free agent]]")?.currentClub,
    ).toBeNull();
    expect(rows("| currentclub = Retired")?.currentClub).toBeNull();
    expect(rows("| currentclub = [[Real Madrid CF|Real Madrid]]")?.currentClub).toEqual({
      name: "Real Madrid",
      article: "Real Madrid CF",
    });
  });

  test("shirt numbers outside a real range or written with notes", () => {
    expect(rows("| clubnumber = 7")?.shirtNumber).toBe(7);
    expect(rows("| clubnumber = 10{{efn|used since 2020}}")?.shirtNumber).toBe(10);
    expect(rows("| clubnumber = 0")?.shirtNumber).toBeNull();
    expect(rows("| clubnumber = —")?.shirtNumber).toBeNull();
  });

  test("a single-word full name carries no information and is dropped", () => {
    expect(rows("| fullname = Neymar")?.fullName).toBeNull();
    expect(rows("| fullname = Neymar da Silva Santos Júnior")?.fullName).toBe(
      "Neymar da Silva Santos Júnior",
    );
  });

  test("nicknames are split, unquoted, de-duplicated and limited", () => {
    expect(
      rows(`| nickname = "El Pibe"; ''Little Star'' / Little star<br>Flash`)?.nicknames,
    ).toEqual(["El Pibe", "Little Star", "Flash"]);
    expect(rows("| nickname = A1, B2, C3, D4, E5, F6")?.nicknames).toHaveLength(4);
    expect(rows("| nickname = see below")?.nicknames).toEqual([]);
  });

  test("a position list is trimmed to three and de-duplicated", () => {
    expect(
      rows(
        "| position = [[Centre-back]]<br>[[Right-back]], [[Centre-back]], [[Defensive midfielder]], [[Winger]]",
      )?.position,
    ).toBe("Centre-back, Right-back, Defensive midfielder");
  });
});

describe("which national team is the senior one", () => {
  test("under-age, Olympic, B and amateur sides are not senior; the full side and an unlinked name are", () => {
    for (const name of [
      "Egypt U20",
      "Egypt U-23",
      "Spain B",
      "Egypt Olympic",
      "Brazil under-17",
      "France XI",
      "Egypt Amateur",
    ]) {
      expect(isSeniorTeam({ name, article: null })).toBe(false);
    }
    expect(isSeniorTeam({ name: "Egypt", article: "Egypt national football team" })).toBe(true);
    expect(isSeniorTeam({ name: "Egypt", article: null })).toBe(true);
    expect(isSeniorTeam({ name: "Egypt", article: "Egypt national under-23 football team" })).toBe(
      false,
    );
  });

  test("a regional side with a few caps loses to the real national team", () => {
    const facts = parseInfobox(
      "{{Infobox football biography\n| nationalteam1 = [[Catalonia national football team|Catalonia]]\n| nationalcaps1 = 3\n| nationalteam2 = [[Spain national football team|Spain]]\n| nationalcaps2 = 80\n| nationalteam3 = [[Spain national under-21 football team|Spain U21]]\n| nationalcaps3 = 99\n}}",
    );
    expect(seniorNational(facts!)?.name).toBe("Spain");
  });

  test("no national rows gives null", () => {
    expect(seniorNational({ national: [] })).toBeNull();
  });
});

describe("the MediaWiki answer", () => {
  const text = "{{Infobox football biography\n| name = X\n}}";

  test("a list of pages (formatversion 2) and an object keyed by page id both give the wikitext", () => {
    const v2 = {
      query: {
        pages: [{ pageid: 1, title: "X", revisions: [{ slots: { main: { content: text } } }] }],
      },
    };
    const v1 = {
      query: { pages: { "1": { title: "X", revisions: [{ slots: { main: { "*": text } } }] } } },
    };
    const old = { query: { pages: { "1": { title: "X", revisions: [{ "*": text }] } } } };
    expect(wikitextOf(v2)).toBe(text);
    expect(wikitextOf(v1)).toBe(text);
    expect(wikitextOf(old)).toBe(text);
  });

  test("a missing page, no revision, an empty text or nonsense gives null", () => {
    expect(wikitextOf({ query: { pages: [{ title: "X", missing: true }] } })).toBeNull();
    expect(wikitextOf({ query: { pages: [{ title: "X", revisions: [] }] } })).toBeNull();
    expect(
      wikitextOf({
        query: { pages: [{ title: "X", revisions: [{ slots: { main: { content: "" } } }] }] },
      }),
    ).toBeNull();
    expect(
      wikitextOf({
        query: { pages: [{ title: "X", revisions: [{ slots: { main: { content: 5 } } }] }] },
      }),
    ).toBeNull();
    for (const bad of [null, undefined, 5, "x", [], {}, { query: null }, { query: { pages: 7 } }])
      expect(wikitextOf(bad)).toBeNull();
  });
});
