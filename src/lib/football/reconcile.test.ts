import { describe, expect, test } from "bun:test";
import {
  birthDateRules,
  clubKey,
  clubRules,
  comparableClubs,
  confidenceOf,
  decide,
  decideCounter,
  heightRules,
  positionList,
  positionRules,
  sameClub,
  shirtNumberRules,
  tally,
  type ClubRef,
} from "./reconcile";

const NOW = new Date("2026-12-08T00:00:00Z");
const birth = birthDateRules(NOW);

describe("decide: the weighted vote", () => {
  test("no claim, or only empty ones, gives nothing", () => {
    expect(decide([], heightRules).value).toBeNull();
    expect(
      decide(
        [
          { source: "pack", value: null },
          { source: "wikidata", value: undefined },
        ],
        heightRules,
      ),
    ).toEqual({
      value: null,
      members: [],
      support: [],
      against: [],
      compared: false,
      agreed: false,
    });
  });

  test("one source alone is used, but nothing was compared", () => {
    const verdict = decide([{ source: "wikidata", value: 178 }], heightRules);
    expect(verdict).toMatchObject({
      value: 178,
      support: ["wikidata"],
      against: [],
      compared: false,
      agreed: false,
    });
  });

  test("two sources that say the same thing agree", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: 178 },
        { source: "wikipedia", value: 178 },
      ],
      heightRules,
    );
    expect(verdict).toMatchObject({
      value: 178,
      support: ["wikidata", "wikipedia"],
      compared: true,
      agreed: true,
    });
  });

  test("two against one: the pair wins even when the lone source is the most trusted", () => {
    const verdict = decide(
      [
        { source: "pack", value: 170 }, // most trusted for height
        { source: "wikidata", value: 185 },
        { source: "wikipedia", value: 185 },
      ],
      heightRules,
    );
    expect(verdict.value).toBe(185);
    expect(verdict.against).toEqual(["pack"]);
    expect(verdict.agreed).toBe(false);
    expect(verdict.compared).toBe(true);
  });

  test("a tie of two goes to the source trusted most for that field", () => {
    const height = decide(
      [
        { source: "wikidata", value: 185 },
        { source: "pack", value: 175 },
      ],
      heightRules,
    );
    expect(height.value).toBe(175); // the pack comes first for height
    const date = decide(
      [
        { source: "pack", value: "1990-05-02" },
        { source: "wikidata", value: "1990-05-03" },
      ],
      birth,
    );
    expect(date.value).toBe("1990-05-03"); // Wikidata comes first for dates
    expect(date.against).toEqual(["pack"]);
  });

  test("Wikipedia (0.9) loses a plain tie of one against one with Wikidata (1)", () => {
    const verdict = decide(
      [
        { source: "wikipedia", value: 190 },
        { source: "wikidata", value: 180 },
      ],
      heightRules,
    );
    expect(verdict.value).toBe(180);
    expect(verdict.against).toEqual(["wikipedia"]);
  });

  test("impossible values are thrown away before voting", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: 4 }, // a height in metres typed as centimetres
        { source: "wikipedia", value: 178 },
      ],
      heightRules,
    );
    expect(verdict).toMatchObject({
      value: 178,
      support: ["wikipedia"],
      against: [],
      compared: false,
    });
  });

  test("our own earlier answer fills a gap but never confirms or contradicts live data", () => {
    const gap = decide([{ source: "earlier", value: 177 }], heightRules);
    expect(gap).toMatchObject({ value: 177, support: ["earlier"], compared: false });
    const live = decide(
      [
        { source: "earlier", value: 190 },
        { source: "wikidata", value: 178 },
      ],
      heightRules,
    );
    expect(live).toMatchObject({ value: 178, against: [], compared: false });
  });

  test("a source that is in both groups (two claims) is never counted against itself", () => {
    const verdict = decide(
      [
        { source: "wikipedia", value: "جناح أيمن" },
        { source: "wikipedia", value: "لاعب وسط" },
        { source: "wikidata", value: "مهاجم" },
      ],
      positionRules,
    );
    expect(verdict.support).toContain("wikipedia");
    expect(verdict.against).not.toContain("wikipedia");
  });
});

describe("birth dates", () => {
  test("a year-only date agrees with a full date of that year, and the full date is the one kept", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: "1992-00-00" },
        { source: "wikipedia", value: "1992-06-15" },
      ],
      birth,
    );
    expect(verdict).toMatchObject({ value: "1992-06-15", compared: true, agreed: true });
  });

  test("a month-only date agrees with a full date in that month only", () => {
    expect(
      decide(
        [
          { source: "wikidata", value: "1992-06-00" },
          { source: "wikipedia", value: "1992-06-15" },
        ],
        birth,
      ).agreed,
    ).toBe(true);
    expect(
      decide(
        [
          { source: "wikidata", value: "1992-06-00" },
          { source: "wikipedia", value: "1992-07-15" },
        ],
        birth,
      ).agreed,
    ).toBe(false);
  });

  test("one day apart is a disagreement, not noise", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: "1992-06-15" },
        { source: "wikipedia", value: "1992-06-14" },
      ],
      birth,
    );
    expect(verdict).toMatchObject({ value: "1992-06-15", against: ["wikipedia"], agreed: false });
  });

  test("dates no footballer can have are dropped: before 1890, or younger than 13", () => {
    expect(decide([{ source: "wikidata", value: "1850-01-01" }], birth).value).toBeNull();
    expect(decide([{ source: "wikidata", value: "2020-01-01" }], birth).value).toBeNull();
    expect(decide([{ source: "wikidata", value: "2013-12-01" }], birth).value).toBe("2013-12-01");
    expect(decide([{ source: "wikidata", value: "not a date" }], birth).value).toBeNull();
  });
});

describe("heights and shirt numbers", () => {
  test("within 2 cm is the same height; the most trusted source's figure is shown", () => {
    const verdict = decide(
      [
        { source: "wikipedia", value: 176 },
        { source: "wikidata", value: 175 },
      ],
      heightRules,
    );
    expect(verdict).toMatchObject({ value: 175, agreed: true });
    expect(
      decide(
        [
          { source: "wikidata", value: 175 },
          { source: "wikipedia", value: 178 },
        ],
        heightRules,
      ).agreed,
    ).toBe(false);
  });

  test("shirt numbers: equal or different, and 0 or 100 are not shirt numbers", () => {
    expect(
      decide(
        [
          { source: "wikidata", value: 11 },
          { source: "wikipedia", value: 11 },
        ],
        shirtNumberRules,
      ).agreed,
    ).toBe(true);
    const clash = decide(
      [
        { source: "wikidata", value: 11 },
        { source: "wikipedia", value: 10 },
      ],
      shirtNumberRules,
    );
    expect(clash).toMatchObject({ value: 11, against: ["wikipedia"] });
    expect(
      decide(
        [
          { source: "wikidata", value: 0 },
          { source: "wikipedia", value: 100 },
        ],
        shirtNumberRules,
      ).value,
    ).toBeNull();
  });
});

describe("positions", () => {
  test("a general name and a specific one in the same line agree, and the specific one is shown", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: "مهاجم" },
        { source: "wikipedia", value: "جناح أيمن" },
      ],
      positionRules,
    );
    expect(verdict).toMatchObject({ value: "جناح أيمن", agreed: true });
    expect(positionList(verdict)).toEqual(["جناح أيمن", "مهاجم"]);
  });

  test("another line of the team is a real disagreement", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: "لاعب وسط" },
        { source: "wikipedia", value: "جناح أيمن" },
      ],
      positionRules,
    );
    expect(verdict.agreed).toBe(false);
    expect(verdict.value).toBe("لاعب وسط"); // Wikidata 1 beats Wikipedia 0.9
  });

  test("words that are not a position are dropped", () => {
    expect(decide([{ source: "wikidata", value: "لاعب كرة قدم" }], positionRules).value).toBeNull();
  });

  test("the list keeps at most three, without repeats", () => {
    const verdict = decide(
      ["مهاجم", "جناح أيمن", "جناح أيسر", "مهاجم صريح", "جناح أيمن"].map((value) => ({
        source: "pack" as const,
        value,
      })),
      positionRules,
    );
    expect(positionList(verdict)).toHaveLength(3);
    expect(positionList(verdict)).not.toContain("مهاجم");
  });
});

describe("counters (appearances, goals): the larger is the fresher", () => {
  const plausible = (n: number) => n >= 0 && n <= 250;

  test("a slightly stale count agrees with a fresh one, and the fresh one is shown", () => {
    const verdict = decideCounter(
      [
        { source: "wikidata", value: 92 },
        { source: "wikipedia", value: 100 },
      ],
      plausible,
    );
    expect(verdict).toMatchObject({ value: 100, agreed: true, compared: true });
  });

  test("a far smaller count is stale, and is recorded as disagreeing", () => {
    const verdict = decideCounter(
      [
        { source: "wikidata", value: 50 },
        { source: "wikipedia", value: 100 },
      ],
      plausible,
    );
    expect(verdict).toMatchObject({ value: 100, against: ["wikidata"], agreed: false });
  });

  test("an impossible figure is ignored; a single source is not a comparison; zero is a real number", () => {
    expect(
      decideCounter(
        [
          { source: "wikipedia", value: 5000 },
          { source: "wikidata", value: 40 },
        ],
        plausible,
      ).value,
    ).toBe(40);
    expect(decideCounter([{ source: "wikidata", value: 40 }], plausible).compared).toBe(false);
    expect(decideCounter([{ source: "wikidata", value: 0 }], plausible).value).toBe(0);
    expect(decideCounter([], plausible).value).toBeNull();
    expect(decideCounter([{ source: "wikidata", value: Number.NaN }], plausible).value).toBeNull();
  });
});

describe("clubs", () => {
  const liverpool: ClubRef = { ar: "ليفربول", en: "Liverpool F.C.", article: "Liverpool F.C." };

  test("club names are compared without the decoration around them", () => {
    expect(clubKey("Liverpool F.C.")).toBe("liverpool");
    expect(clubKey("FC Barcelona")).toBe("barcelona");
    expect(clubKey("Paris Saint-Germain F.C.")).toBe("paris saint germain");
    expect(clubKey("Real Madrid CF")).toBe("real madrid");
    expect(clubKey("Atlético Madrid")).toBe("atletico madrid");
    expect(clubKey("Al-Ahly SC")).toBe("al ahly");
    expect(clubKey(null)).toBe("");
  });

  test("the same club in different words is recognised; look-alikes are not", () => {
    expect(sameClub(liverpool, { ar: null, en: "Liverpool", article: "Liverpool F.C." })).toBe(
      true,
    );
    expect(sameClub(liverpool, { ar: "نادي ليفربول", en: null, article: null })).toBe(true);
    expect(
      sameClub(
        { ar: null, en: null, article: "Inter Milan" },
        { ar: null, en: "Internazionale", article: "Inter Milan" },
      ),
    ).toBe(true);
    expect(
      sameClub(
        { ar: null, en: "Real Madrid", article: null },
        { ar: null, en: "Real Betis", article: null },
      ),
    ).toBe(false);
    expect(
      sameClub(
        { ar: null, en: "Manchester United", article: null },
        { ar: null, en: "Manchester City", article: null },
      ),
    ).toBe(false);
    expect(
      sameClub(
        { ar: null, en: "Real Madrid", article: null },
        { ar: null, en: "Real Madrid Castilla", article: null },
      ),
    ).toBe(false);
    expect(
      sameClub({ ar: null, en: null, article: null }, { ar: null, en: null, article: null }),
    ).toBe(false);
  });

  test("an Arabic-only claim cannot be compared with an English-only one", () => {
    expect(
      comparableClubs(
        { ar: "ليفربول", en: null, article: null },
        { ar: null, en: "Liverpool", article: null },
      ),
    ).toBe(false);
    expect(comparableClubs(liverpool, { ar: null, en: "Liverpool", article: null })).toBe(true);
    expect(comparableClubs(liverpool, { ar: "ريال مدريد", en: null, article: null })).toBe(true);
  });

  test("Wikidata and the infobox naming the same club agree, and the Arabic name is the one shown", () => {
    const verdict = decide(
      [
        { source: "wikipedia", value: { ar: null, en: "Liverpool", article: "Liverpool F.C." } },
        { source: "wikidata", value: liverpool },
      ],
      clubRules,
    );
    expect(verdict).toMatchObject({ agreed: true, compared: true });
    expect(verdict.value?.ar).toBe("ليفربول");
  });

  test("a different club in the infobox is a disagreement, and Wikidata still decides the club shown", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: liverpool },
        { source: "wikipedia", value: { ar: null, en: "Real Madrid", article: "Real Madrid CF" } },
      ],
      clubRules,
    );
    expect(verdict.value?.ar).toBe("ليفربول");
    expect(verdict.against).toEqual(["wikipedia"]);
    expect(verdict.agreed).toBe(false);
  });

  test("an Arabic pack club and an English infobox club are not compared at all", () => {
    const verdict = decide(
      [
        { source: "pack", value: { ar: "ليفربول", en: null, article: null } },
        { source: "wikipedia", value: { ar: null, en: "Real Madrid", article: null } },
      ],
      clubRules,
    );
    expect(verdict).toMatchObject({ compared: false, against: [] });
  });

  test("with Wikidata silent, the infobox's English club fills the gap", () => {
    const verdict = decide(
      [{ source: "wikipedia", value: { ar: null, en: "Liverpool", article: "Liverpool F.C." } }],
      clubRules,
    );
    expect(verdict.value).toEqual({ ar: null, en: "Liverpool", article: "Liverpool F.C." });
  });
});

describe("tally and confidence", () => {
  const agreed = decide(
    [
      { source: "wikidata", value: 178 },
      { source: "wikipedia", value: 178 },
    ],
    heightRules,
  );
  const clashed = decide(
    [
      { source: "wikidata", value: 170 },
      { source: "wikipedia", value: 185 },
    ],
    heightRules,
  );
  const alone = decide([{ source: "wikidata", value: 178 }], heightRules);

  test("only real comparisons are counted", () => {
    expect(tally([agreed, clashed, alone])).toEqual({ checked: 2, agreed: 1 });
    expect(tally([])).toEqual({ checked: 0, agreed: 0 });
  });

  test("confidence grows with completeness and agreement and stays between 0.30 and 0.97", () => {
    const full = confidenceOf({ coverage: 1, checked: 5, agreed: 5 });
    const oneClash = confidenceOf({ coverage: 1, checked: 5, agreed: 4 });
    const allClash = confidenceOf({ coverage: 1, checked: 5, agreed: 0 });
    const single = confidenceOf({ coverage: 1, checked: 0, agreed: 0 });
    const sparse = confidenceOf({ coverage: 0.33, checked: 0, agreed: 0 });
    expect(full).toBe(0.97);
    expect(full).toBeGreaterThan(oneClash);
    expect(oneClash).toBeGreaterThan(single);
    expect(single).toBeGreaterThan(allClash);
    expect(single).toBeGreaterThan(sparse);
    expect(single).toBeCloseTo(0.81, 2);
    for (const value of [full, oneClash, allClash, single, sparse]) {
      expect(value).toBeGreaterThanOrEqual(0.3);
      expect(value).toBeLessThanOrEqual(0.97);
    }
  });

  test("nonsense input is clamped, never NaN", () => {
    expect(confidenceOf({ coverage: 5, checked: 3, agreed: 3 })).toBe(0.97);
    expect(confidenceOf({ coverage: -2, checked: 0, agreed: 0 })).toBeGreaterThanOrEqual(0.3);
    expect(Number.isNaN(confidenceOf({ coverage: 0.5, checked: 0, agreed: 0 }))).toBe(false);
  });
});

describe("a source that lists several answers splits its vote", () => {
  test("Wikidata's three positions do not outvote the infobox when it agrees with one of them", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: "مهاجم" },
        { source: "wikidata", value: "لاعب وسط" },
        { source: "wikidata", value: "مدافع" },
        { source: "wikipedia", value: "ظهير أيمن" },
      ],
      positionRules,
    );
    expect(positionList(verdict)).toEqual(["ظهير أيمن", "مدافع"]);
    expect(verdict.support).toEqual(["wikipedia", "wikidata"]);
  });

  test("two identical claims from one source are still one vote", () => {
    const verdict = decide(
      [
        { source: "wikidata", value: 180 },
        { source: "wikidata", value: 180 },
        { source: "wikipedia", value: 170 },
      ],
      heightRules,
    );
    expect(verdict.value).toBe(180);
  });

  test("birth dates are compared by agreement, and the helper tells whether two dates can be one person's", async () => {
    const { birthDatesAgree } = await import("./reconcile");
    expect(birthDatesAgree("1992-00-00", "1992-06-15")).toBe(true);
    expect(birthDatesAgree("1992-06-15", "1992-06-15")).toBe(true);
    expect(birthDatesAgree("1992-06-15", "1993-06-15")).toBe(false);
    expect(birthDatesAgree("1992-06-15", "1992-06-16")).toBe(false);
  });
});
