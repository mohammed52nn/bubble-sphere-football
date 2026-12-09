import { describe, expect, test } from "bun:test";
import type { InfoboxFacts, InfoboxRow } from "./infobox";
import type { PackPlayer } from "./player-pack";
import { careerFromInfobox, mergeCareer, mergeProfile, type MergeInput } from "./profile-merge";
import type { CareerStep, PlayerProfile } from "./types";
import type { WikidataFacts } from "./wikidata-facts.server";

const NOW = new Date("2026-12-08T00:00:00Z");

const facts = (over: Partial<WikidataFacts> = {}): WikidataFacts => ({
  qid: "Q1",
  birthDate: null,
  deathDate: null,
  nationality: null,
  position: null,
  height: null,
  club: null,
  foot: null,
  shirtNumber: null,
  career: [],
  achievements: [],
  clubLogo: null,
  nationalTeam: null,
  titles: { ar: null, en: null },
  ...over,
});
const box = (over: Partial<InfoboxFacts> = {}): InfoboxFacts => ({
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
  ...over,
});
const row = (over: Partial<InfoboxRow> = {}): InfoboxRow => ({
  name: "X",
  article: null,
  from: null,
  to: null,
  open: false,
  loan: false,
  caps: null,
  goals: null,
  ...over,
});
const pack = (over: Partial<PackPlayer> = {}): PackPlayer => ({
  fullName: "عمر ناصر حسن السيد",
  birthDate: "1996-03-09",
  nationality: "مصر",
  position: "جناح أيمن",
  foot: "اليسرى",
  height: "178 سم",
  bio: "نبذة",
  career: [{ period: "2018–", club: "ليفربول" }],
  achievements: [],
  ...over,
});
const step = (over: Partial<CareerStep> = {}): CareerStep => ({
  period: "",
  club: "",
  note: null,
  ...over,
});
const run = (input: Partial<MergeInput>) =>
  mergeProfile({
    facts: null,
    pack: null,
    previous: null,
    infobox: null,
    coach: false,
    now: NOW,
    ...input,
  });

const LIVERPOOL = { club: "ليفربول", clubEn: "Liverpool F.C.", clubArticle: "Liverpool F.C." };

describe("without an infobox the old order of precedence stands", () => {
  const merged = run({
    facts: facts({
      birthDate: "1996-03-09",
      nationality: "مصر",
      position: "forward",
      height: "176 سم",
      shirtNumber: "11",
      ...LIVERPOOL,
    }),
    pack: pack(),
  });

  test("pack's height text and position wording, Wikidata's club and number", () => {
    expect(merged.birthDate).toBe("1996-03-09");
    expect(merged.height).toBe("178 سم");
    expect(merged.position).toBe("جناح أيمن");
    expect(merged.club).toBe("ليفربول");
    expect(merged.shirtNumber).toBe("11");
    expect(merged.fullName).toBe("عمر ناصر حسن السيد");
  });

  test("a career and a national team are left to the caller's own order", () => {
    expect(merged.career).toBeNull();
    expect(merged.nationalTeam).toBeNull();
    expect(merged.usedInfobox).toBe(false);
  });

  test("the pack and Wikidata disagreeing on height are compared, and Wikidata's 176 is within 2 cm of the pack's 178", () => {
    expect(merged.verification.checked).toBeGreaterThanOrEqual(2); // birth date, height and position were all compared
    expect(merged.verification.agreed).toBe(merged.verification.checked);
  });

  test("a complete profile with agreeing sources earns a high confidence", () => {
    expect(merged.confidence).toBeGreaterThanOrEqual(0.95);
  });
});

describe("nothing at all", () => {
  test("no source and no earlier profile: empty fields and the base confidence", () => {
    const merged = run({});
    expect(merged).toMatchObject({
      birthDate: null,
      height: null,
      position: null,
      club: null,
      shirtNumber: null,
      nicknames: [],
      socials: [],
      career: null,
      nationalTeam: null,
      confidence: 0.4,
    });
  });

  test("only an earlier profile: its values and its confidence are kept", () => {
    const previous = {
      birthDate: "1996-03-09",
      height: "178 سم",
      position: "جناح",
      club: "ليفربول",
      shirtNumber: "11",
      nationality: "مصر",
      fullName: "اسم قديم",
      confidence: 0.77,
      nicknames: ["لقب"],
      birthPlace: "طنطا",
      league: "الدوري",
      weight: "70 كغ",
      socials: [],
    } as unknown as PlayerProfile;
    const merged = run({ previous });
    expect(merged).toMatchObject({
      birthDate: "1996-03-09",
      height: "178 سم",
      position: "جناح",
      club: "ليفربول",
      shirtNumber: "11",
      fullName: "اسم قديم",
      confidence: 0.77,
      nicknames: ["لقب"],
      birthPlace: "طنطا",
      league: "الدوري",
      weight: "70 كغ",
    });
  });
});

describe("the infobox completes and checks", () => {
  test("a year-only birth date is completed by the full date, and the infobox is listed as a source", () => {
    const merged = run({
      facts: facts({ birthDate: "1996-00-00" }),
      infobox: box({ birthDate: "1996-03-09" }),
    });
    expect(merged.birthDate).toBe("1996-03-09");
    expect(merged.usedInfobox).toBe(true);
  });

  test("a birth date one day apart is a disagreement; Wikidata's is shown and the confidence pays for it", () => {
    const agree = run({
      facts: facts({
        birthDate: "1996-03-09",
        nationality: "مصر",
        position: "مهاجم",
        height: "178 سم",
      }),
      infobox: box({ birthDate: "1996-03-09" }),
    });
    const clash = run({
      facts: facts({
        birthDate: "1996-03-09",
        nationality: "مصر",
        position: "مهاجم",
        height: "178 سم",
      }),
      infobox: box({ birthDate: "1996-03-10" }),
    });
    expect(clash.birthDate).toBe("1996-03-09");
    expect(clash.verification).toEqual({ checked: 1, agreed: 0 });
    expect(agree.verification).toEqual({ checked: 1, agreed: 1 });
    expect(agree.confidence).toBeGreaterThan(clash.confidence);
  });

  test("a missing height comes from the infobox; an agreeing one keeps the first source's wording", () => {
    expect(run({ infobox: box({ heightCm: 181 }), facts: facts() }).height).toBe("181 سم");
    expect(run({ pack: pack(), infobox: box({ heightCm: 179 }) }).height).toBe("178 سم");
  });

  test("an impossible height from the infobox is ignored", () => {
    expect(run({ facts: facts({ height: "175 سم" }), infobox: box({ heightCm: 17 }) }).height).toBe(
      "175 سم",
    );
  });

  test("a general Wikidata position and a specific infobox one agree, and the specific one is shown", () => {
    const merged = run({
      facts: facts({ position: "مهاجم" }),
      infobox: box({ position: "Right winger, forward" }),
    });
    expect(merged.position).toBe("جناح أيمن");
    expect(merged.positions).toEqual(["جناح أيمن", "مهاجم"]);
    expect(merged.usedInfobox).toBe(true);
  });

  test("a pack position that two other sources contradict loses to them", () => {
    const merged = run({
      pack: pack({ position: "لاعب وسط" }),
      facts: facts({ position: "مهاجم" }),
      infobox: box({ position: "Striker" }),
    });
    expect(merged.position).toBe("مهاجم صريح");
  });

  test("the pack's curated wording survives when it is on the winning side", () => {
    const merged = run({
      pack: pack({ position: "مهاجم / جناح أيمن" }),
      facts: facts({ position: "مهاجم" }),
      infobox: box({ position: "Right winger" }),
    });
    expect(merged.position).toBe("مهاجم / جناح أيمن");
  });

  test("a full name: the pack, then Wikidata's birth name, then the infobox", () => {
    expect(
      run({ pack: pack(), infobox: box({ fullName: "Omar Nasser Hassan Al-Sayed" }) }).fullName,
    ).toBe("عمر ناصر حسن السيد");
    expect(run({ infobox: box({ fullName: "Omar Nasser Hassan Al-Sayed" }) }).fullName).toBe(
      "Omar Nasser Hassan Al-Sayed",
    );
    const extras = {
      birthName: "عمر ناصر حسن",
      nicknames: [],
      weightKg: null,
      positions: [],
      league: null,
      socials: [],
      honours: [],
      female: false,
      birthPlace: null,
    };
    expect(
      run({ facts: facts({ extras }), infobox: box({ fullName: "Omar Nasser Hassan Al-Sayed" }) })
        .fullName,
    ).toBe("عمر ناصر حسن");
  });
});

describe("the club and the shirt number", () => {
  test("Wikidata's club is shown; the infobox naming the same club (in other words) is agreement", () => {
    const merged = run({
      facts: facts({ ...LIVERPOOL, career: [step({ club: "ليفربول" })] }),
      infobox: box({ currentClub: { name: "Liverpool", article: "Liverpool F.C." } }),
    });
    expect(merged.club).toBe("ليفربول");
    expect(merged.verification).toEqual({ checked: 1, agreed: 1 });
  });

  test("a different club in the infobox does not replace Wikidata's, and is counted as a disagreement", () => {
    const merged = run({
      facts: facts({ ...LIVERPOOL, career: [step({ club: "ليفربول" })] }),
      infobox: box({ currentClub: { name: "Real Madrid", article: "Real Madrid CF" } }),
    });
    expect(merged.club).toBe("ليفربول");
    expect(merged.verification).toEqual({ checked: 1, agreed: 0 });
  });

  test("the infobox fills the club only where Wikidata knows no career at all", () => {
    const infobox = box({ currentClub: { name: "Liverpool", article: "Liverpool F.C." } });
    expect(run({ facts: facts(), infobox }).club).toBe("Liverpool");
    // Wikidata knows his career and says he has no current club (retired, or between clubs): not overridden
    expect(
      run({ facts: facts({ career: [step({ club: "ليفربول", period: "2018–2022" })] }), infobox })
        .club,
    ).toBeNull();
  });

  test("the pack's still-open stint and an earlier answer keep their place in the old order", () => {
    const previous = { club: "ناد قديم" } as unknown as PlayerProfile;
    expect(run({ pack: pack(), previous, infobox: null }).club).toBe("ناد قديم");
    expect(run({ pack: pack() }).club).toBe("ليفربول");
  });

  test("the shirt number: both sources for the same club agree; another club's number is not borrowed", () => {
    const base = { ...LIVERPOOL, shirtNumber: "11", career: [step({ club: "ليفربول" })] };
    const same = run({
      facts: facts(base),
      infobox: box({
        shirtNumber: 11,
        currentClub: { name: "Liverpool", article: "Liverpool F.C." },
      }),
    });
    expect(same.shirtNumber).toBe("11");
    expect(same.verification.agreed).toBe(same.verification.checked);
    // the infobox shows another club: its number is not compared at all
    const other = run({
      facts: facts(base),
      infobox: box({
        shirtNumber: 10,
        currentClub: { name: "Real Madrid", article: "Real Madrid CF" },
      }),
    });
    expect(other.shirtNumber).toBe("11");
    expect(
      run({
        facts: facts({ ...LIVERPOOL, career: [step()] }),
        infobox: box({
          shirtNumber: 10,
          currentClub: { name: "Real Madrid", article: "Real Madrid CF" },
        }),
      }).shirtNumber,
    ).toBeNull();
  });

  test("a missing number comes from the infobox when it is the same club", () => {
    const merged = run({
      facts: facts({ ...LIVERPOOL, career: [step({ club: "ليفربول" })] }),
      infobox: box({
        shirtNumber: 10,
        currentClub: { name: "Liverpool", article: "Liverpool F.C." },
      }),
    });
    expect(merged.shirtNumber).toBe("10");
    expect(merged.usedInfobox).toBe(true);
  });

  test("a number written in an odd way on Wikidata is kept as it was, never lost", () => {
    expect(run({ facts: facts({ shirtNumber: "7 (2019)" }) }).shirtNumber).toBe("7 (2019)");
  });
});

describe("career", () => {
  const wikidata: CareerStep[] = [
    step({
      club: "المقاولون العرب",
      period: "2014–2016",
      from: "2014-00-00",
      to: "2016-00-00",
      en: "Al Mokawloon Al Arab SC",
      article: "Al Mokawloon Al Arab SC",
    }),
    step({
      club: "بازل",
      period: "2016–2018",
      from: "2016-07-01",
      to: "2018-00-00",
      matches: 40,
      goals: null,
      en: "FC Basel",
      article: "FC Basel",
    }),
    step({
      club: "ليفربول",
      period: "2018–",
      from: "2018-07-01",
      to: null,
      matches: 240,
      goals: 150,
      en: "Liverpool F.C.",
      article: "Liverpool F.C.",
    }),
  ];
  const rows: InfoboxRow[] = [
    row({
      name: "Al Mokawloon",
      article: "Al Mokawloon Al Arab SC",
      from: 2014,
      to: 2016,
      caps: 38,
      goals: 11,
    }),
    row({ name: "Basel", article: "FC Basel", from: 2016, to: 2018, caps: 47, goals: 9 }),
    row({
      name: "Liverpool",
      article: "Liverpool F.C.",
      from: 2018,
      open: true,
      caps: 254,
      goals: 155,
    }),
  ];

  test("missing numbers are filled; a finished stay keeps Wikidata's; an open one takes the fresher", () => {
    const merged = mergeCareer(wikidata, rows);
    expect(merged.map((s) => [s.matches ?? null, s.goals ?? null])).toEqual([
      [38, 11],
      [40, 9],
      [254, 155],
    ]);
  });

  test("the input is not changed, and a club the infobox does not list stays as it is", () => {
    const before = JSON.stringify(wikidata);
    const merged = mergeCareer(wikidata, [rows[2]!]);
    expect(JSON.stringify(wikidata)).toBe(before);
    expect(merged[0]).toBe(wikidata[0]!);
    expect(merged[1]?.goals).toBeNull();
  });

  test("a loan and the permanent move to the same club are matched to the right years", () => {
    const wd = [
      step({
        club: "روما",
        period: "2015–2016",
        from: "2015-00-00",
        to: "2016-00-00",
        en: "A.S. Roma",
        article: "A.S. Roma",
      }),
      step({
        club: "روما",
        period: "2016–2017",
        from: "2016-00-00",
        to: "2017-00-00",
        en: "A.S. Roma",
        article: "A.S. Roma",
      }),
    ];
    const rs = [
      row({ name: "Roma", article: "A.S. Roma", from: 2016, to: 2017, caps: 31, goals: 15 }),
      row({
        name: "Roma",
        article: "A.S. Roma",
        from: 2015,
        to: 2016,
        loan: true,
        caps: 34,
        goals: 14,
      }),
    ];
    expect(mergeCareer(wd, rs).map((s) => s.matches)).toEqual([34, 31]);
  });

  test("a stay whose start is more than a year from every row is not matched", () => {
    const wd = [
      step({
        club: "ليفربول",
        period: "2010–2012",
        from: "2010-00-00",
        to: "2012-00-00",
        en: "Liverpool F.C.",
        article: "Liverpool F.C.",
      }),
    ];
    expect(
      mergeCareer(wd, [
        row({ name: "Liverpool", article: "Liverpool F.C.", from: 2018, caps: 5, goals: 1 }),
      ])[0]?.matches,
    ).toBeUndefined();
  });

  test("a career built from the infobox alone: loans marked like the pack does, the open row left open", () => {
    expect(
      careerFromInfobox([
        row({ name: "Basel", article: "FC Basel", from: 2016, to: 2018, caps: 47, goals: 9 }),
        row({
          name: "Fiorentina",
          article: "ACF Fiorentina",
          from: 2017,
          to: 2017,
          loan: true,
          caps: 6,
          goals: 2,
        }),
        row({
          name: "Liverpool",
          article: "Liverpool F.C.",
          from: 2018,
          open: true,
          caps: 254,
          goals: 155,
        }),
      ]),
    ).toEqual([
      {
        period: "2016–2018",
        club: "Basel",
        note: null,
        from: "2016-00-00",
        to: "2018-00-00",
        matches: 47,
        goals: 9,
        logo: null,
        en: "Basel",
        article: "FC Basel",
      },
      {
        period: "2017–2017",
        club: "Fiorentina (إعارة)",
        note: null,
        from: "2017-00-00",
        to: "2017-00-00",
        matches: 6,
        goals: 2,
        logo: null,
        en: "Fiorentina",
        article: "ACF Fiorentina",
      },
      {
        period: "2018–",
        club: "Liverpool",
        note: null,
        from: "2018-00-00",
        to: null,
        matches: 254,
        goals: 155,
        logo: null,
        en: "Liverpool",
        article: "Liverpool F.C.",
      },
    ]);
  });

  test("the infobox career is used only when nobody else has a career", () => {
    const infobox = box({ clubs: [row({ name: "Basel", from: 2016, to: 2018 })] });
    expect(run({ facts: facts(), infobox }).career?.[0]?.club).toBe("Basel");
    expect(run({ facts: facts(), pack: pack(), infobox }).career).toBeNull();
    expect(
      run({
        facts: facts(),
        previous: { career: [step({ club: "سابق" })] } as unknown as PlayerProfile,
        infobox,
      }).career,
    ).toBeNull();
    expect(
      run({ facts: facts({ career: [step({ club: "ليفربول", period: "2018–" })] }), infobox })
        .career?.[0]?.club,
    ).toBe("ليفربول");
  });
});

describe("national team", () => {
  const egypt = box({
    national: [
      row({
        name: "Egypt U20",
        article: "Egypt national under-20 football team",
        from: 2012,
        to: 2013,
        caps: 15,
        goals: 4,
      }),
      row({
        name: "Egypt",
        article: "Egypt national football team",
        from: 2014,
        open: true,
        caps: 100,
        goals: 58,
      }),
    ],
  });

  test("a stale Wikidata count is raised to the fresher infobox count; the name and period stay Wikidata's", () => {
    const merged = run({
      facts: facts({
        nationalTeam: { name: "منتخب مصر", matches: 92, goals: 55, period: "2014–" },
      }),
      infobox: egypt,
    });
    expect(merged.nationalTeam).toEqual({
      name: "منتخب مصر",
      matches: 100,
      goals: 58,
      period: "2014–",
    });
    expect(merged.usedInfobox).toBe(true);
  });

  test("Wikidata's count is kept when it is the larger, and under-20 rows are never the senior record", () => {
    const merged = run({
      facts: facts({
        nationalTeam: { name: "منتخب مصر", matches: 120, goals: 60, period: "2014–" },
      }),
      infobox: egypt,
    });
    expect(merged.nationalTeam).toMatchObject({ matches: 120, goals: 60 });
  });

  test("when Wikidata has the team but no numbers, the infobox gives them", () => {
    const merged = run({
      facts: facts({ nationalTeam: { name: "منتخب مصر", matches: null, goals: null, period: "" } }),
      infobox: egypt,
    });
    expect(merged.nationalTeam).toMatchObject({ matches: 100, goals: 58 });
  });

  test("with no Wikidata record, the infobox makes one only when it is his own country's team", () => {
    const ok = run({
      facts: facts({ nationality: "مصر", nationalityEn: "Egypt" }),
      infobox: egypt,
    });
    expect(ok.nationalTeam).toEqual({
      name: "منتخب مصر",
      matches: 100,
      goals: 58,
      period: "2014–",
    });
    expect(
      run({ facts: facts({ nationality: "المغرب", nationalityEn: "Morocco" }), infobox: egypt })
        .nationalTeam,
    ).toBeNull();
    expect(run({ facts: facts({ nationality: "مصر" }), infobox: egypt }).nationalTeam).toBeNull(); // no English nationality to check against
  });

  test("a row with neither caps nor goals is not a record", () => {
    const empty = box({
      national: [row({ name: "Egypt", article: "Egypt national football team" })],
    });
    expect(
      run({ facts: facts({ nationality: "مصر", nationalityEn: "Egypt" }), infobox: empty })
        .nationalTeam,
    ).toBeNull();
  });
});

describe("what comes from one place", () => {
  const extras = {
    birthPlace: "طنطا، مصر",
    nicknames: ["الفرعون"],
    birthName: null,
    weightKg: 72,
    positions: [],
    league: "الدوري الإنجليزي الممتاز",
    socials: [
      { kind: "x" as const, label: "إكس (تويتر)", handle: "@omar", url: "https://x.com/omar" },
    ],
    honours: [],
    female: false,
  };

  test("birth place, nicknames, weight, league and accounts from Wikidata", () => {
    const merged = run({
      facts: facts({ extras }),
      infobox: box({ birthPlace: "Tanta, Egypt", nicknames: ["The Pharaoh"] }),
    });
    expect(merged).toMatchObject({
      birthPlace: "طنطا، مصر",
      nicknames: ["الفرعون"],
      weight: "72 كغ",
      league: "الدوري الإنجليزي الممتاز",
    });
    expect(merged.socials).toHaveLength(1);
  });

  test("the infobox's English place and nicknames fill what Wikidata lacks", () => {
    const merged = run({
      facts: facts(),
      infobox: box({ birthPlace: "Tanta, Egypt", nicknames: ["The Pharaoh"] }),
    });
    expect(merged).toMatchObject({ birthPlace: "Tanta, Egypt", nicknames: ["The Pharaoh"] });
    expect(merged.usedInfobox).toBe(true);
  });

  test("when Wikidata could not be read, the earlier league is kept; when it was read and has none, there is none", () => {
    const previous = { league: "الدوري القديم" } as unknown as PlayerProfile;
    expect(run({ facts: null, pack: pack(), previous }).league).toBe("الدوري القديم");
    expect(run({ facts: facts(), previous }).league).toBeNull();
  });
});

describe("a coach", () => {
  test("the infobox of a playing career says nothing reliable about him and is not used", () => {
    const merged = run({
      coach: true,
      facts: facts({ birthDate: "1970-01-01" }),
      infobox: box({
        birthDate: "1970-01-02",
        heightCm: 190,
        position: "Striker",
        fullName: "Some Famous Coach",
      }),
    });
    expect(merged.birthDate).toBe("1970-01-01");
    expect(merged.height).toBeNull();
    expect(merged.fullName).toBeNull();
    expect(merged.usedInfobox).toBe(false);
  });
});
