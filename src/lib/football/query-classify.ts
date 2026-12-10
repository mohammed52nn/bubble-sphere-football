/** Pure, AI-free query understanding: league and nationality keywords. Clubs/players resolve via Wikidata. */

/**
 * What a person typed, made safe to hand to a full-text search: letters, marks, digits, spaces,
 * apostrophes and dots only. Search operators (quotes, colons such as `insource:`, minus, tilde,
 * wildcards, parentheses) never reach the search engine, so a query can never change what is searched.
 */
export function plainTerms(text: string): string {
  return text
    .replace(/[^\p{L}\p{M}\p{N}\s'’.]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function normAr(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface LeagueDef { qid: string; label: string; keys: string[] }
export interface NationDef { qid: string; label: string; keys: string[] }

export const LEAGUES: LeagueDef[] = [
  { qid: "Q9448", label: "الدوري الإنجليزي الممتاز", keys: ["الدوري الانجليزي", "البريميرليج", "بريميرليغ", "البريمرليج", "premier league", "epl"] },
  { qid: "Q324867", label: "الدوري الإسباني", keys: ["الدوري الاسباني", "الليغا", "الليجا", "لاليغا", "la liga", "laliga"] },
  { qid: "Q15804", label: "الدوري الإيطالي", keys: ["الدوري الايطالي", "الكالتشيو", "سيري ا", "serie a"] },
  { qid: "Q82595", label: "الدوري الألماني", keys: ["الدوري الالماني", "البوندسليغا", "البوندسليجا", "bundesliga"] },
  { qid: "Q13394", label: "الدوري الفرنسي", keys: ["الدوري الفرنسي", "ليغ 1", "ليج 1", "ligue 1"] },
  { qid: "Q255633", label: "الدوري السعودي", keys: ["الدوري السعودي", "دوري روشن", "روشن", "saudi pro league", "saudi league"] },
  { qid: "Q680619", label: "الدوري المصري", keys: ["الدوري المصري", "egyptian premier league", "egyptian league"] },
  { qid: "Q570246", label: "الدوري المغربي", keys: ["الدوري المغربي", "البطوله المغربيه", "botola"] },
  { qid: "Q167541", label: "الدوري الهولندي", keys: ["الدوري الهولندي", "eredivisie"] },
  { qid: "Q182994", label: "الدوري البرتغالي", keys: ["الدوري البرتغالي", "primeira liga", "liga portugal"] },
  { qid: "Q18741", label: "الدوري التركي", keys: ["الدوري التركي", "super lig", "süper lig"] },
  { qid: "Q18543", label: "الدوري الأمريكي", keys: ["الدوري الامريكي", "mls", "major league soccer"] },
].map((l) => ({ ...l, keys: l.keys.map(normAr) }));

const N = (qid: string, label: string, ...keys: string[]): NationDef => ({ qid, label, keys: keys.map(normAr) });
export const NATIONS: NationDef[] = [
  N("Q79", "مصر", "مصري", "مصريين", "مصر", "egypt", "egyptian"),
  N("Q851", "السعودية", "سعودي", "سعوديين", "السعوديه", "saudi"),
  N("Q1028", "المغرب", "مغربي", "مغاربه", "المغرب", "morocco", "moroccan"),
  N("Q262", "الجزائر", "جزائري", "جزائريين", "الجزائر", "algeria", "algerian"),
  N("Q948", "تونس", "تونسي", "تونسيين", "تونس", "tunisia", "tunisian"),
  N("Q796", "العراق", "عراقي", "العراق", "iraq", "iraqi"),
  N("Q810", "الأردن", "اردني", "الاردن", "jordan", "jordanian"),
  N("Q846", "قطر", "قطري", "قطر", "qatar", "qatari"),
  N("Q878", "الإمارات", "اماراتي", "الامارات", "uae", "emirati"),
  N("Q858", "سوريا", "سوري", "سوريا", "syria", "syrian"),
  N("Q822", "لبنان", "لبناني", "لبنان", "lebanon"),
  N("Q842", "عُمان", "عماني", "عمان", "oman"),
  N("Q142", "فرنسا", "فرنسي", "فرنسيين", "فرنسا", "france", "french"),
  N("Q155", "البرازيل", "برازيلي", "برازيليين", "البرازيل", "brazil", "brazilian"),
  N("Q414", "الأرجنتين", "ارجنتيني", "الارجنتين", "argentina", "argentine", "argentinian"),
  N("Q29", "إسبانيا", "اسباني", "اسبانيا", "spain", "spanish"),
  N("Q21", "إنجلترا", "انجليزي", "انجلترا", "england", "english"),
  N("Q183", "ألمانيا", "الماني", "المانيا", "germany", "german"),
  N("Q45", "البرتغال", "برتغالي", "البرتغال", "portugal", "portuguese"),
  N("Q38", "إيطاليا", "ايطالي", "ايطاليا", "italy", "italian"),
  N("Q55", "هولندا", "هولندي", "هولندا", "netherlands", "dutch"),
  N("Q31", "بلجيكا", "بلجيكي", "بلجيكا", "belgium", "belgian"),
  N("Q224", "كرواتيا", "كرواتي", "كرواتيا", "croatia", "croatian"),
  N("Q1041", "السنغال", "سنغالي", "السنغال", "senegal", "senegalese"),
  N("Q1033", "نيجيريا", "نيجيري", "نيجيريا", "nigeria", "nigerian"),
  N("Q117", "غانا", "غاني", "غانا", "ghana"),
  N("Q1008", "ساحل العاج", "ايفواري", "ساحل العاج", "ivory coast", "ivorian"),
  N("Q1009", "الكاميرون", "كاميروني", "الكاميرون", "cameroon"),
  N("Q77", "الأوروغواي", "اوروغوياني", "الاوروغواي", "uruguay", "uruguayan"),
  N("Q739", "كولومبيا", "كولومبي", "كولومبيا", "colombia", "colombian"),
  N("Q20", "النرويج", "نرويجي", "النرويج", "norway", "norwegian"),
  N("Q43", "تركيا", "تركي", "تركيا", "turkey", "turkish"),
  N("Q17", "اليابان", "ياباني", "اليابان", "japan", "japanese"),
  N("Q884", "كوريا الجنوبية", "كوري", "كوريا", "korea", "korean"),
  N("Q30", "الولايات المتحدة", "امريكي", "امريكا", "usa", "american"),
];

export interface PositionDef {
  id: "goalkeeper" | "defender" | "midfielder" | "forward";
  /** Arabic wording used in the "what we showed" sentence. */
  label: string;
  /** Matched (case-insensitive) against the English label of the player's Wikidata position. */
  wikidataPattern: string;
  keys: string[];
  /** Words that identify the position in the built-in pack (Arabic), used when open data is unavailable. */
  packWords: string[];
}

const POS = (id: PositionDef["id"], label: string, wikidataPattern: string, keys: string[], packWords: string[]): PositionDef => ({
  id,
  label,
  wikidataPattern,
  keys: keys.map(normAr),
  packWords: packWords.map(normAr),
});

export const POSITIONS: PositionDef[] = [
  POS("goalkeeper", "حراس المرمى", "goalkeeper", ["حارس مرمى", "حراس مرمى", "حراس المرمى", "حارس المرمى", "حراس", "حارس", "goalkeepers", "goalkeeper", "keepers", "keeper"], ["حارس"]),
  POS("defender", "المدافعين", "defender|back", ["قلب دفاع", "قلوب دفاع", "مدافعين", "مدافعون", "مدافع", "ظهيرين", "ظهير", "defenders", "defender", "centre backs", "center backs", "centre back", "center back", "full backs", "fullbacks"], ["مدافع", "ظهير", "قلب دفاع"]),
  POS("midfielder", "لاعبي الوسط", "midfield", ["لاعبي وسط", "لاعبين وسط", "لاعب وسط", "لاعبي الوسط", "خط الوسط", "خط وسط", "وسط ميدان", "midfielders", "midfielder"], ["وسط"]),
  POS("forward", "المهاجمين", "forward|striker|winger", ["مهاجمين", "مهاجمون", "مهاجم", "هدافين", "هداف", "اجنحه", "جناح", "forwards", "forward", "strikers", "striker", "attackers", "attacker", "wingers", "winger"], ["مهاجم", "جناح"]),
];

/** Longest keys first, so "لاعب وسط" wins over a shorter overlapping key. */
const POSITION_KEYS = POSITIONS.flatMap((position) => position.keys.map((key) => ({ position, key, words: key.split(" ") })))
  .sort((a, b) => b.words.length - a.words.length || b.key.length - a.key.length);

/** Take a position word out of the query (token-wise, so the remaining original spelling is untouched). */
function extractPosition(tokens: string[]): { position: PositionDef | null; tokens: string[] } {
  const norm = tokens.map(normAr);
  for (const { position, words } of POSITION_KEYS) {
    for (let i = 0; i + words.length <= norm.length; i++) {
      if (words.every((word, j) => norm[i + j] === word)) {
        return { position, tokens: [...tokens.slice(0, i), ...tokens.slice(i + words.length)] };
      }
    }
  }
  return { position: null, tokens };
}

export type QueryIntent =
  | { kind: "league"; league: LeagueDef; position: PositionDef | null }
  | { kind: "nation"; nation: NationDef; position: PositionDef | null }
  | { kind: "position"; position: PositionDef }
  | { kind: "entity"; text: string; position: PositionDef | null };

// NOTE: JavaScript's \b does not work with Arabic letters, so words are compared one by one instead.
const FILLER = new Set(
  ["لاعبين", "لاعبي", "لاعبو", "لاعب", "نجوم", "نجم", "افضل", "اشهر", "منتخب", "من", "في", "الحاليين", "حاليا", "الان", "players", "player", "best", "top", "stars", "star", "from", "of", "the", "in"].map(normAr),
);
const withoutFiller = (text: string) => text.split(" ").filter((word) => word && !FILLER.has(word)).join(" ");
/** Describing words that are never part of a name ("أفضل لاعبي ريال مدريد" → "ريال مدريد"). */
const DESCRIPTORS = new Set(
  ["لاعبين", "لاعبي", "لاعبو", "لاعب", "نجوم", "نجم", "افضل", "اشهر", "الحاليين", "حاليا", "الان", "players", "player", "best", "top", "stars", "star"].map(normAr),
);
const dropAl = (text: string) => text.replace(/(^| )ال(?=\p{L}{3,})/gu, "$1");

/** Classify a free-text query without AI. League/nation by keyword; everything else is a name to resolve. */
export function classifyQuery(query: string): QueryIntent {
  const extracted = extractPosition(query.trim().split(/\s+/).filter(Boolean));
  const position = extracted.position;
  const q = normAr(extracted.tokens.join(" "));
  const stripped = withoutFiller(q);
  // Only a position word (maybe with "best"/"top"): a general "show me strikers" search.
  if (!stripped) return position ? { kind: "position", position } : { kind: "entity", text: query.trim(), position: null };

  const padded = ` ${q} `;
  // Leagues first ("الدوري السعودي" must not be read as the nation "سعودي").
  for (const league of LEAGUES) if (league.keys.some((k) => padded.includes(` ${k} `) || q === k)) return { kind: "league", league, position };
  if (q.split(" ").some((word) => word === "دوري" || word === "league")) {
    for (const nation of NATIONS) {
      const league = LEAGUES.find((l) => l.label.includes(nation.label));
      if (league && nation.keys.some((k) => padded.includes(` ${k} `))) return { kind: "league", league, position };
    }
  }
  const strippedBare = dropAl(stripped);
  const paddedBare = ` ${dropAl(q)} `;
  for (const nation of NATIONS) {
    const hit = nation.keys.some(
      (k) =>
        stripped === k ||
        strippedBare === k ||
        ((padded.includes(` ${k} `) || paddedBare.includes(` ${k} `)) && stripped.split(" ").length <= 2),
    );
    if (hit) return { kind: "nation", nation, position };
  }
  const text = extracted.tokens.filter((token) => !DESCRIPTORS.has(normAr(token))).join(" ").trim();
  return { kind: "entity", text: text || extracted.tokens.join(" ").trim() || query.trim(), position };
}

/** Unbiased shuffle (the `sort(() => Math.random() - 0.5)` trick favours some orders). */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

/**
 * Keep the most notable first, vary the rest so repeated searches feel alive. `pool` is how many of the best
 * are considered at all: with a list ordered by reads it keeps the variety from reaching down to obscure players.
 */
export function shuffleTop<T>(
  items: readonly T[],
  n: number,
  pool: number = Infinity,
  random: () => number = Math.random,
): T[] {
  return [...items.slice(0, 3), ...shuffled(items.slice(3, pool), random)].slice(0, n);
}

/** Folded form for forgiving name comparison: accents, hamza, case and punctuation do not matter. */
export const foldName = normAr;

/** Roster entries whose names contain every word of the query (any order, any accent/hamza spelling). */
export function rosterMatches<T extends { latinName: string; displayName: string }>(roster: readonly T[], query: string): T[] {
  const words = foldName(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  return roster.filter((player) => {
    const hay = ` ${foldName(player.latinName)} ${foldName(player.displayName)} `;
    return words.every((word) => hay.includes(word));
  });
}

/** "بيليه (لاعب كرة قدم)" → "بيليه": drop a trailing disambiguation in brackets from a label. */
export function cleanLabel(label: string): string {
  return label.replace(/\s*[(（][^)）]*[)）]\s*$/, "").trim() || label.trim();
}

/**
 * Of several search hits, which one is "the" answer? If the best match is a player, prefer the most
 * notable player among the hits (so "Pelé" gives the legend, not a namesake); clubs and national
 * teams keep Wikidata's own relevance order. Ties keep the original order.
 */
export function pickPrimary<T extends { kind: string; links: number }>(entities: readonly T[]): T | undefined {
  const first = entities[0];
  if (!first || first.kind !== "player") return first;
  let best = first;
  for (const entity of entities) if (entity.kind === "player" && entity.links > best.links) best = entity;
  return best;
}

/** Other plausible spellings of a name that found nothing (Arabic letter variants, doubled Latin letters). */
export function spellingVariants(text: string): string[] {
  const t = text.trim();
  const out = new Set<string>();
  if (/[؀-ۿ]/.test(t)) {
    out.add(t.replace(/[أإآ]/g, "ا"));
    out.add(t.replace(/ى/g, "ي"));
    out.add(t.replace(/ي(?=\s|$)/g, "ى"));
    out.add(t.replace(/ة/g, "ه"));
    out.add(t.replace(/ه(?=\s|$)/g, "ة"));
    out.add(t.replace(/(.)\1+/g, "$1"));
  } else {
    const plain = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out.add(plain);
    out.add(plain.replace(/([a-z])\1+/gi, "$1"));
    out.add(plain.replace(/ph/gi, "f").replace(/ou/gi, "u"));
  }
  out.delete(t);
  return [...out].filter(Boolean).slice(0, 4);
}
