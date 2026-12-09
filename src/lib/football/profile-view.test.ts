import { expect, test } from "bun:test";
import { classifyAchievement, clubBars, formatPartialDate, groupAchievements, quickStats, statsNote, stepDetails, verificationLine, yearsLabel } from "./profile-view";

const step = (club: string, period: string, matches?: number, goals?: number) => ({ club, period, note: null, matches: matches ?? null, goals: goals ?? null });

test("quick stats add up only when every club has the number", () => {
  const full = quickStats({ career: [step("أ", "2000–2005", 100, 30), step("ب", "2005–2010", 50, 10)], position: "مهاجم" });
  expect(full.cards.map((c) => c.value)).toEqual(["150", "40"]);
  expect(full.note).not.toBeNull();
  const partial = quickStats({ career: [step("أ", "2000–2005", 100, 30), step("ب", "2005–2010")], position: "مهاجم" });
  expect(partial.cards).toEqual([]);
  expect(partial.note).toBeNull();
});

test("a real zero is kept, a missing number is not invented", () => {
  const r = quickStats({ career: [step("أ", "2000–2005", 10, 0)], position: "مهاجم" });
  expect(r.cards.find((c) => c.label.includes("أهداف"))?.value).toBe("0");
  expect(quickStats({ career: [], position: "مهاجم" }).cards).toEqual([]);
});

test("goalkeepers get no goal cards; national team is separate and labelled", () => {
  const r = quickStats({
    career: [step("أ", "2000–2005", 100, 1)],
    position: "حارس مرمى",
    nationalTeam: { name: "منتخب إيطاليا", matches: 176, goals: 0, period: "1997–2018" },
  });
  expect(r.cards.map((c) => c.label)).toEqual(["مباريات مع الأندية", "مباريات دولية"]);
  expect(r.cards[1]?.hint).toBe("منتخب إيطاليا");
});

test("club bars need two clubs with real numbers", () => {
  expect(clubBars([step("أ", "2000–2005", 100, 30)], "مهاجم")).toBeNull();
  expect(clubBars([step("أ", "2000–2005", 100, 30), step("ب", "2005–2010", 5, 1)], "مهاجم")?.length).toBe(2);
  expect(clubBars([step("أ", "2000–2005", 100, 30), step("ب", "2005–2010", 5, 1)], "حارس")).toBeNull();
});

test("partial dates and durations", () => {
  expect(formatPartialDate("2010-07-01")).toBe("1 يوليو 2010");
  expect(formatPartialDate("2010-07-00")).toBe("يوليو 2010");
  expect(formatPartialDate("2010-00-00")).toBe("2010");
  expect(formatPartialDate(null)).toBeNull();
  expect([0, 1, 2, 4, 12].map(yearsLabel)).toEqual(["أقل من سنة", "سنة", "سنتان", "4 سنوات", "12 سنة"]);
  const career = [{ ...step("أ", "2000–2004"), from: "2000-00-00", to: "2004-00-00" }, { ...step("ب", "2004–"), from: "2004-08-01", to: null }];
  const d0 = stepDetails(career, 0, new Date("2026-12-03"));
  expect(d0?.duration).toBe("4 سنوات");
  expect(d0?.nextClub).toBe("ب");
  const d1 = stepDetails(career, 1, new Date("2026-12-03"));
  expect(d1?.open).toBe(true);
  expect(d1?.previousClub).toBe("أ");
  expect(stepDetails(career, 5)).toBeNull();
});

test("achievements are grouped and never repeated", () => {
  expect(classifyAchievement("الكرة الذهبية")).toBe("individual");
  expect(classifyAchievement("MLS Newcomer of the Year Award")).toBe("individual");
  expect(classifyAchievement("دوري أبطال أوروبا")).toBe("team");
  expect(classifyAchievement("كأس العالم للأندية")).toBe("team");
  expect(classifyAchievement("أفضل لاعب في دوري أبطال أوروبا")).toBe("individual");
  expect(classifyAchievement("رقم قياسي في عدد الأهداف")).toBe("record");
  expect(classifyAchievement("وسام الاستحقاق")).toBe("other");
  const g = groupAchievements(["الكرة الذهبية", "الكرة الذهبية ", "دوري أبطال أوروبا"]);
  expect(g.individual.length).toBe(1);
  expect(g.team.length).toBe(1);
});

test("the note under the numbers names every source they came from", () => {
  const input = { career: [step("أ", "2000–2005", 100, 30)], position: "مهاجم" };
  expect(quickStats(input).note).toBe("الأرقام كما هي مسجّلة في ويكي بيانات، وقد تقتصر على الدوري.");
  expect(quickStats({ ...input, fromWikipedia: true }).note).toBe("الأرقام كما هي مسجّلة في ويكي بيانات وويكيبيديا، وقد تقتصر على الدوري.");
  expect(statsNote(false, true)).toBe("الأرقام كما هي مسجّلة في ويكي بيانات لكل نادٍ، وقد تقتصر على الدوري.");
  expect(statsNote(true, true)).toBe("الأرقام كما هي مسجّلة في ويكي بيانات وويكيبيديا لكل نادٍ، وقد تقتصر على الدوري.");
});

test("the verification line counts comparisons in correct Arabic, and is silent when nothing was compared", () => {
  expect(verificationLine({ checked: 0, agreed: 0 })).toBeNull();
  expect(verificationLine(undefined)).toBeNull();
  expect(verificationLine(null)).toBeNull();
  expect(verificationLine({ checked: 1, agreed: 1 })).toBe("تمت مطابقة معلومة واحدة بين مصادر مستقلة — الاتفاق: 1 من 1");
  expect(verificationLine({ checked: 2, agreed: 1 })).toBe("تمت مطابقة معلومتين بين مصادر مستقلة — الاتفاق: 1 من 2");
  expect(verificationLine({ checked: 5, agreed: 4 })).toBe("تمت مطابقة 5 معلومات بين مصادر مستقلة — الاتفاق: 4 من 5");
  expect(verificationLine({ checked: 10, agreed: 10 })).toBe("تمت مطابقة 10 معلومات بين مصادر مستقلة — الاتفاق: 10 من 10");
  expect(verificationLine({ checked: 11, agreed: 0 })).toBe("تمت مطابقة 11 معلومة بين مصادر مستقلة — الاتفاق: 0 من 11");
  expect(verificationLine({ checked: 3, agreed: 9 })).toBe("تمت مطابقة 3 معلومات بين مصادر مستقلة — الاتفاق: 3 من 3"); // never more agreed than compared
});
