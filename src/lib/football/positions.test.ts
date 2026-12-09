import { expect, test } from "bun:test";
import { arabicPosition, arabicPositions, positionClass, positionNames } from "./positions";

test("a position belongs to one line of the team, in Arabic or English", () => {
  expect(positionClass("Goalkeeper")).toBe("goalkeeper");
  expect(positionClass("حارس مرمى")).toBe("goalkeeper");
  expect(positionClass("Centre-back")).toBe("defender");
  expect(positionClass("قلب دفاع")).toBe("defender");
  expect(positionClass("Right-back")).toBe("defender");
  expect(positionClass("ظهير أيسر")).toBe("defender");
  expect(positionClass("Wing-back")).toBe("defender");
  expect(positionClass("Right winger")).toBe("forward");
  expect(positionClass("جناح أيمن")).toBe("forward");
  expect(positionClass("Striker")).toBe("forward");
  expect(positionClass("مهاجم صريح")).toBe("forward");
});

test("defensive and attacking midfielders are midfielders, not defenders or forwards", () => {
  expect(positionClass("Defensive midfielder")).toBe("midfielder");
  expect(positionClass("Attacking midfielder")).toBe("midfielder");
  expect(positionClass("لاعب وسط مدافع")).toBe("midfielder");
  expect(positionClass("لاعب وسط مهاجم")).toBe("midfielder");
});

test("words that say nothing about a position give null", () => {
  expect(positionClass(null)).toBeNull();
  expect(positionClass("")).toBeNull();
  expect(positionClass("footballer")).toBeNull();
  expect(positionClass("لاعب كرة قدم")).toBeNull();
});

test("English positions get their Arabic names, most specific first", () => {
  expect(arabicPosition("Right winger")).toBe("جناح أيمن");
  expect(arabicPosition("Left winger")).toBe("جناح أيسر");
  expect(arabicPosition("Winger")).toBe("جناح");
  expect(arabicPosition("Centre-back")).toBe("قلب دفاع");
  expect(arabicPosition("Right-back")).toBe("ظهير أيمن");
  expect(arabicPosition("Right wing-back")).toBe("ظهير جناح"); // a wing-back is not a winger
  expect(arabicPosition("Defensive midfielder")).toBe("لاعب وسط مدافع");
  expect(arabicPosition("Midfielder")).toBe("لاعب وسط");
  expect(arabicPosition("Second striker")).toBe("مهاجم ثانٍ");
  expect(arabicPosition("Striker")).toBe("مهاجم صريح");
  expect(arabicPosition("Centre-forward")).toBe("مهاجم صريح");
  expect(arabicPosition("Forward")).toBe("مهاجم");
  expect(arabicPosition("Goalkeeper")).toBe("حارس مرمى");
  expect(arabicPosition("Defender")).toBe("مدافع");
  expect(arabicPosition("Coach")).toBeNull();
  expect(arabicPosition(undefined)).toBeNull();
});

test("a list of positions is split, translated and de-duplicated", () => {
  expect(arabicPositions("Right winger, forward")).toEqual(["جناح أيمن", "مهاجم"]);
  expect(arabicPositions("Striker / Forward")).toEqual(["مهاجم صريح", "مهاجم"]);
  expect(arabicPositions("Winger and left winger")).toEqual(["جناح", "جناح أيسر"]);
  expect(arabicPositions("Midfielder, midfielder")).toEqual(["لاعب وسط"]);
  expect(arabicPositions("unknown words")).toEqual([]);
  expect(arabicPositions(null)).toEqual([]);
});

test("a text in Arabic or English gives its positions as Arabic names, never splitting a name", () => {
  expect(positionNames("مهاجم / جناح أيمن")).toEqual(["مهاجم", "جناح أيمن"]);
  expect(positionNames("Right winger, forward")).toEqual(["جناح أيمن", "مهاجم"]);
  expect(positionNames("لاعب وسط، مهاجم")).toEqual(["لاعب وسط", "مهاجم"]); // "وسط" is not a conjunction + "سط"
  expect(positionNames("forward")).toEqual(["مهاجم"]);
  expect(positionNames("وسط هجومي")).toEqual(["وسط هجومي"]);
  expect(positionNames("something else")).toEqual([]);
  expect(positionNames(null)).toEqual([]);
});
