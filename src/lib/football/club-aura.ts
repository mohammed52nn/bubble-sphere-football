/** Club colour aura + player archetype badge. Pure, client-safe. */
export interface ClubAura {
  a: string; // primary club colour (oklch)
  b: string; // secondary club colour (oklch)
}

const AURAS: { keys: string[]; aura: ClubAura }[] = [
  { keys: ["النصر", "al-nassr", "al nassr"], aura: { a: "oklch(0.85 0.16 90)", b: "oklch(0.35 0.12 262)" } },
  { keys: ["الهلال", "al-hilal", "al hilal"], aura: { a: "oklch(0.5 0.2 262)", b: "oklch(0.9 0.01 250)" } },
  { keys: ["الاتحاد", "ittihad"], aura: { a: "oklch(0.85 0.16 92)", b: "oklch(0.25 0.01 250)" } },
  { keys: ["الأهلي", "الاهلي", "al-ahli", "al ahly"], aura: { a: "oklch(0.55 0.2 145)", b: "oklch(0.55 0.21 25)" } },
  { keys: ["ريال مدريد", "real madrid"], aura: { a: "oklch(0.97 0.01 90)", b: "oklch(0.8 0.13 85)" } },
  { keys: ["برشلونة", "barcelona"], aura: { a: "oklch(0.45 0.17 15)", b: "oklch(0.42 0.17 262)" } },
  { keys: ["أتلتيكو", "atlético", "atletico"], aura: { a: "oklch(0.55 0.21 25)", b: "oklch(0.4 0.14 262)" } },
  { keys: ["ليفربول", "liverpool"], aura: { a: "oklch(0.52 0.21 25)", b: "oklch(0.75 0.12 175)" } },
  { keys: ["طرابزون", "trabzon"], aura: { a: "oklch(0.42 0.15 10)", b: "oklch(0.72 0.11 230)" } },
  { keys: ["مانشستر سيتي", "manchester city"], aura: { a: "oklch(0.75 0.11 230)", b: "oklch(0.95 0.01 250)" } },
  { keys: ["مانشستر يونايتد", "manchester united"], aura: { a: "oklch(0.55 0.22 27)", b: "oklch(0.85 0.15 90)" } },
  { keys: ["أرسنال", "ارسنال", "arsenal"], aura: { a: "oklch(0.58 0.22 27)", b: "oklch(0.95 0.01 250)" } },
  { keys: ["تشيلسي", "chelsea"], aura: { a: "oklch(0.45 0.17 262)", b: "oklch(0.9 0.01 250)" } },
  { keys: ["توتنهام", "tottenham"], aura: { a: "oklch(0.95 0.01 250)", b: "oklch(0.3 0.08 265)" } },
  { keys: ["بايرن", "bayern"], aura: { a: "oklch(0.55 0.22 25)", b: "oklch(0.5 0.15 255)" } },
  { keys: ["دورتموند", "dortmund"], aura: { a: "oklch(0.88 0.17 95)", b: "oklch(0.25 0.01 250)" } },
  { keys: ["باريس", "paris saint", "psg"], aura: { a: "oklch(0.35 0.12 262)", b: "oklch(0.55 0.21 25)" } },
  { keys: ["يوفنتوس", "juventus"], aura: { a: "oklch(0.95 0 0)", b: "oklch(0.3 0 0)" } },
  { keys: ["ميلان", "ac milan", "milan"], aura: { a: "oklch(0.52 0.21 25)", b: "oklch(0.25 0.01 250)" } },
  { keys: ["إنتر", "انتر", "inter"], aura: { a: "oklch(0.45 0.17 262)", b: "oklch(0.3 0.02 250)" } },
  { keys: ["إنتر ميامي", "inter miami"], aura: { a: "oklch(0.8 0.1 350)", b: "oklch(0.25 0.01 250)" } },
];

export const DEFAULT_AURA: ClubAura = { a: "oklch(0.72 0.13 234)", b: "oklch(0.85 0.11 210)" };

export function clubAura(club: string | null | undefined): ClubAura {
  const c = (club ?? "").toLowerCase();
  if (!c) return DEFAULT_AURA;
  // Longer keys first so «إنتر ميامي» wins over «إنتر».
  let best: { len: number; aura: ClubAura } | null = null;
  for (const entry of AURAS)
    for (const k of entry.keys)
      if (c.includes(k) && (!best || k.length > best.len)) best = { len: k.length, aura: entry.aura };
  return best?.aura ?? DEFAULT_AURA;
}

export interface Archetype {
  label: string;
  icon: string;
}

export function archetypeFor(position: string | null | undefined): Archetype | null {
  const p = (position ?? "").toLowerCase();
  if (!p) return null;
  if (/حارس|goalkeeper|keeper/.test(p)) return { label: "الحارس الأمين", icon: "🧤" };
  if (/مدافع|ظهير|قلب دفاع|defender|back/.test(p)) return { label: "جدار دفاعي", icon: "🛡️" };
  if (/جناح|winger|wing/.test(p)) return { label: "سهم نفّاث", icon: "⚡" };
  if (/مهاجم|رأس حربة|forward|striker/.test(p)) return { label: "قنّاص الشباك", icon: "🎯" };
  if (/وسط|صانع|midfield|playmaker/.test(p)) return { label: "مايسترو الميدان", icon: "🪄" };
  return null;
}
