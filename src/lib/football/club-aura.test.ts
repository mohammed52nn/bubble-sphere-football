/// <reference types="bun" />
import { expect, test } from "bun:test";
import { archetypeFor, clubAura, DEFAULT_AURA } from "./club-aura";

test("Al-Nassr gets its own aura, unknown clubs the default", () => {
  expect(clubAura("النصر السعودي")).not.toEqual(DEFAULT_AURA);
  expect(clubAura("نادٍ مجهول")).toEqual(DEFAULT_AURA);
});
test("Inter Miami is not mistaken for Inter", () => {
  expect(clubAura("إنتر ميامي")).not.toEqual(clubAura("إنتر"));
});
test("positions map to archetypes", () => {
  expect(archetypeFor("جناح أيمن")?.label).toBe("سهم نفّاث");
  expect(archetypeFor("حارس مرمى")?.label).toBe("الحارس الأمين");
  expect(archetypeFor(null)).toBeNull();
});
