import { describe, expect, test } from "bun:test";
import { profileSummary, type SummaryInput } from "./profile-summary";

const base: SummaryInput = {
  name: "عمر ناصر",
  female: false,
  status: "active",
  nationality: "مصر",
  position: "جناح أيمن",
  birthDate: "1996-03-09",
  birthPlace: "طنطا، مصر",
  deathDate: null,
  club: "ليفربول",
  lastClub: null,
  league: "الدوري الإنجليزي الممتاز",
  shirtNumber: "11",
  nickname: "الفرعون",
  clubs: ["المقاولون العرب", "بازل", "تشيلسي", "ليفربول"],
  national: { name: "منتخب مصر", matches: 100, goals: 58 },
  honours: [
    "الكرة الذهبية (2019)",
    "دوري أبطال أوروبا (2019)",
    "الدوري الإنجليزي (2020)",
    "كأس العالم للأندية",
  ],
};

describe("an active player", () => {
  const text = profileSummary(base)!;

  test("every sentence is built only from the given facts", () => {
    expect(text).toBe(
      "عمر ناصر لاعب كرة قدم من مصر، يُلقَّب بـ«الفرعون»، يلعب في مركز جناح أيمن. " +
        "وُلد في 9 مارس 1996 في طنطا، مصر. " +
        "يلعب حاليًا لصالح نادي ليفربول في الدوري الإنجليزي الممتاز ويرتدي القميص رقم 11. " +
        "مرّ في مسيرته بأندية منها المقاولون العرب وبازل وتشيلسي. " +
        "دوليًا، خاض 100 مباراة مع منتخب مصر وسجّل 58 هدفًا. " +
        "من أبرز إنجازاته: الكرة الذهبية (2019)، دوري أبطال أوروبا (2019)، الدوري الإنجليزي (2020).",
    );
  });

  test("the clubs he passed through never repeat the club just named", () => {
    expect(text).not.toContain("وبازل وتشيلسي وليفربول");
  });
});

describe("grammar follows the player's sex", () => {
  const text = profileSummary({ ...base, female: true })!;

  test("a woman footballer gets feminine forms throughout", () => {
    expect(text).toContain("لاعبة كرة قدم من مصر");
    expect(text).toContain("تُلقَّب بـ«الفرعون»");
    expect(text).toContain("تلعب في مركز");
    expect(text).toContain("وُلدت في 9 مارس 1996");
    expect(text).toContain("تلعب حاليًا لصالح");
    expect(text).toContain("وترتدي القميص رقم 11");
    expect(text).toContain("مرّت في مسيرتها");
    expect(text).toContain("خاضت 100 مباراة");
    expect(text).toContain("وسجّلت 58 هدفًا");
    expect(text).toContain("من أبرز إنجازاتها");
    expect(text).not.toMatch(/(?<![؀-ۿ])(?:يلعب|ويرتدي|خاض|وسجّل)(?![؀-ۿ])/);
  });
});

describe("numbers agree with what they count", () => {
  const goals = (matches: number | null, goalsN: number | null) =>
    profileSummary({ ...base, national: { name: "منتخب مصر", matches, goals: goalsN } })!;

  test("one, two, three to ten, and more", () => {
    expect(goals(1, 1)).toContain("خاض مباراة واحدة مع منتخب مصر وسجّل هدفًا واحدًا");
    expect(goals(2, 2)).toContain("خاض مباراتين مع منتخب مصر وسجّل هدفين");
    expect(goals(7, 5)).toContain("خاض 7 مباريات مع منتخب مصر وسجّل 5 أهداف");
    expect(goals(10, 10)).toContain("خاض 10 مباريات مع منتخب مصر وسجّل 10 أهداف");
    expect(goals(11, 11)).toContain("خاض 11 مباراة مع منتخب مصر وسجّل 11 هدفًا");
    expect(goals(100, 0)).toContain("خاض 100 مباراة مع منتخب مصر.");
  });

  test("goals without matches, and nothing at all when both are zero or unknown", () => {
    expect(goals(null, 3)).toContain("دوليًا، سجّل 3 أهداف مع منتخب مصر");
    expect(goals(0, 0)).not.toContain("دوليًا");
    expect(goals(null, null)).not.toContain("دوليًا");
  });
});

describe("a player who no longer plays", () => {
  test("a retired player: past tense, his last club, no current club or number", () => {
    const text = profileSummary({
      ...base,
      status: "retired",
      club: null,
      lastClub: "تشيلسي",
      league: null,
      shirtNumber: null,
    })!;
    expect(text).toContain("كان يلعب في مركز جناح أيمن");
    expect(text).toContain("كان آخر أنديته نادي تشيلسي.");
    expect(text).not.toContain("حاليًا");
    expect(text).not.toContain("القميص");
  });

  test("a deceased player: the death is added to the birth sentence", () => {
    const text = profileSummary({
      ...base,
      status: "deceased",
      deathDate: "2022-12-29",
      club: null,
      lastClub: "سانتوس",
      birthDate: "1940-10-23",
      birthPlace: null,
    })!;
    expect(text).toContain("وُلد في 23 أكتوبر 1940، وتوفي في 29 ديسمبر 2022.");
    expect(text).toContain("كان آخر أنديته نادي سانتوس.");
  });

  test("a woman who has died: feminine forms for the death too", () => {
    const text = profileSummary({
      ...base,
      female: true,
      status: "deceased",
      deathDate: "2020-01-01",
      club: null,
      lastClub: "نادي الأهلي",
    })!;
    expect(text).toContain("وتوفيت في 1 يناير 2020");
    expect(text).toContain("كان آخر أنديتها نادي الأهلي.");
  });
});

describe("dates and names are written as they are known", () => {
  test("a birth year alone is 'عام', a month and year is 'في'", () => {
    expect(profileSummary({ ...base, birthDate: "1996-00-00", birthPlace: null })).toContain(
      "وُلد عام 1996.",
    );
    expect(profileSummary({ ...base, birthDate: "1996-03-00", birthPlace: null })).toContain(
      "وُلد في مارس 1996.",
    );
  });

  test("a place with no date, and no birth sentence when neither is known", () => {
    expect(profileSummary({ ...base, birthDate: null })).toContain("وُلد في طنطا، مصر.");
    expect(profileSummary({ ...base, birthDate: null, birthPlace: null })).not.toContain("وُلد");
  });

  test("a club that already says 'نادي' or is written in Latin letters gets no prefix", () => {
    expect(profileSummary({ ...base, club: "نادي الهلال" })).toContain("لصالح نادي الهلال");
    expect(profileSummary({ ...base, club: "نادي الهلال" })).not.toContain("نادي نادي");
    expect(profileSummary({ ...base, club: "Liverpool" })).toContain("لصالح Liverpool");
  });

  test("a shirt number that is not a number is left out", () => {
    expect(profileSummary({ ...base, shirtNumber: "7 (2019)" })).not.toContain("القميص");
  });

  test("a short career is not listed, and a two-club career names no 'other' clubs", () => {
    expect(profileSummary({ ...base, clubs: ["بازل", "ليفربول"] })).not.toContain("مرّ في مسيرته");
    expect(profileSummary({ ...base, clubs: ["بازل", "تشيلسي", "ليفربول"] })).toContain(
      "منها بازل وتشيلسي.",
    );
  });
});

describe("when there is too little to say", () => {
  const bare: SummaryInput = {
    name: "لاعب",
    female: false,
    status: "active",
    nationality: null,
    position: null,
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    club: null,
    lastClub: null,
    league: null,
    shirtNumber: null,
    nickname: null,
    clubs: [],
    national: null,
    honours: [],
  };

  test("nothing known gives null, never a made-up paragraph", () => {
    expect(profileSummary(bare)).toBeNull();
  });

  test("one fact alone is not enough, and facts that say nothing about what or where he plays are not either", () => {
    expect(profileSummary({ ...bare, nationality: "مصر" })).toBeNull();
    expect(
      profileSummary({ ...bare, birthDate: "1996-03-09", birthPlace: "طنطا", honours: ["لقب"] }),
    ).toBeNull();
  });

  test("two facts are enough", () => {
    expect(profileSummary({ ...bare, nationality: "مصر", position: "مهاجم" })).toBe(
      "لاعب لاعب كرة قدم من مصر، يلعب في مركز مهاجم.",
    );
  });
});
