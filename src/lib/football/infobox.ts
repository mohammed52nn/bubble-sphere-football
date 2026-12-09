/**
 * Reads the infobox of an English Wikipedia football biography (the wikitext of the article's lead
 * section) into plain facts: full name, birth, height, position, current club and shirt number,
 * nicknames, and the year-by-year club and national-team rows with appearances and goals.
 *
 * Pure: no network. Wikitext is hostile ground (templates inside templates, links with pipes,
 * references, comments), so parameters are split only on pipes that sit outside every `{{…}}` and
 * `[[…]]`, and whatever cannot be understood comes back as null instead of a guess.
 */

export interface InfoboxRow {
  /** Club or national team as displayed: "Liverpool", "Egypt U23". */
  name: string;
  /** Title of the linked Wikipedia article: "Liverpool F.C.". Identifies the club better than the display text. */
  article: string | null;
  from: number | null;
  to: number | null;
  /** The years end with a dash ("2017–"): he is still there. */
  open: boolean;
  loan: boolean;
  caps: number | null;
  goals: number | null;
}

export interface InfoboxFacts {
  fullName: string | null;
  /** "1992-06-15"; unknown parts are "00" ("1992-00-00"), the same shape Wikidata uses. */
  birthDate: string | null;
  deathDate: string | null;
  birthPlace: string | null;
  heightCm: number | null;
  /** As written, plain text: "Right winger, forward". */
  position: string | null;
  currentClub: { name: string; article: string | null } | null;
  shirtNumber: number | null;
  nicknames: string[];
  /** Senior clubs in the order of the infobox. */
  clubs: InfoboxRow[];
  /** Every national-team row (senior and youth) in the order of the infobox. */
  national: InfoboxRow[];
}

/* ------------------------------ wikitext scanning ------------------------------ */

/** Splits on `|` that is outside every `{{…}}` and `[[…]]`. */
export function splitTop(text: string): string[] {
  const parts: string[] = [];
  let curly = 0;
  let square = 0;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (c === "{" && n === "{") {
      curly++;
      i++;
    } else if (c === "}" && n === "}") {
      if (curly > 0) curly--;
      i++;
    } else if (c === "[" && n === "[") {
      square++;
      i++;
    } else if (c === "]" && n === "]") {
      if (square > 0) square--;
      i++;
    } else if (c === "|" && curly === 0 && square === 0) {
      parts.push(text.slice(last, i));
      last = i + 1;
    }
  }
  parts.push(text.slice(last));
  return parts;
}

/** Index just after the `}}` that closes the template opened at `start`, or -1 when it never closes. */
function templateEnd(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (c === "{" && n === "{") {
      depth++;
      i++;
    } else if (c === "}" && n === "}") {
      depth--;
      i++;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

const stripComments = (text: string) => text.replace(/<!--[\s\S]*?-->/g, "");
const stripRefs = (text: string) =>
  text
    .replace(/<ref\b[^>]*\/>/gi, "")
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<\/?references[^>]*>/gi, "");

/* ------------------------------ templates ------------------------------ */

interface TemplateArgs {
  positional: string[];
  named: Map<string, string>;
}

function templateArgs(parts: string[]): TemplateArgs {
  const positional: string[] = [];
  const named = new Map<string, string>();
  for (const part of parts) {
    const m = /^\s*([A-Za-z_][\w -]*?)\s*=\s*([\s\S]*)$/.exec(part);
    if (m && m[1] !== undefined) named.set(m[1].toLowerCase(), (m[2] ?? "").trim());
    else positional.push(part.trim());
  }
  return { positional, named };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Year, month and day are numbers; month or day 0 means "not known". */
function isoParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1800 || year > 2100) return null;
  const m = Number.isInteger(month) && month >= 1 && month <= 12 ? month : 0;
  const d = m > 0 && Number.isInteger(day) && day >= 1 && day <= 31 ? day : 0;
  return `${year}-${pad2(m)}-${pad2(d)}`;
}

const toInt = (text: string | undefined) =>
  text !== undefined && /^\d+$/.test(text.trim()) ? Number(text) : NaN;

/** Wikipedia date templates → ISO text ("1992-06-15"), so one parser can read every form. */
function dateTemplate(name: string, p: string[]): string | null {
  const at =
    name.startsWith("birth date and age2") || name.startsWith("birth-date and age2") ? 3 : 0;
  if (/^(?:birth|death|start|end)[ -]?(?:date|year)/.test(name) || /^(?:bda|dda)\b/.test(name)) {
    const y = toInt(p[at]);
    const m = toInt(p[at + 1]);
    const d = toInt(p[at + 2]);
    return isoParts(y, Number.isNaN(m) ? 0 : m, Number.isNaN(d) ? 0 : d);
  }
  return null;
}

const HEIGHT_NAMES = new Set(["height", "convert", "cvt"]);

/** `{{height|m=1.75}}`, `{{height|ft=5|in=9}}`, `{{convert|1.75|m|ftin}}` → text a height parser understands. */
function heightTemplate(name: string, args: TemplateArgs): string | null {
  if (!HEIGHT_NAMES.has(name)) return null;
  if (name === "height") {
    const m = args.named.get("m");
    const cm = args.named.get("cm");
    const ft = args.named.get("ft");
    const inch = args.named.get("in");
    if (m) return `${m} m`;
    if (cm) return `${cm} cm`;
    if (ft) return `${ft} ft ${inch ?? "0"} in`;
    return null;
  }
  const [a, unit, b, unit2] = args.positional;
  if (a && unit === "ft" && b && unit2 === "in") return `${a} ft ${b} in`; // 5 ft 9 in: the inches must not be lost
  if (a && unit && /^(?:m|cm|ft)$/.test(unit)) return `${a} ${unit}`;
  return null;
}

const PASS_THROUGH = new Set([
  "nowrap",
  "small",
  "smaller",
  "big",
  "larger",
  "nobold",
  "noitalic",
  "nobr",
  "center",
  "centre",
  "bold",
  "italic",
  "strong",
  "em",
  "abbr",
  "tooltip",
]);
const LIST_NAMES = new Set(["plainlist", "flatlist", "plain list", "flat list"]);
const ITEM_LIST_NAMES = new Set([
  "unbulleted list",
  "ubl",
  "ublist",
  "hlist",
  "bulleted list",
  "plain list items",
]);

function expandTemplate(inner: string): string {
  const parts = splitTop(inner);
  const name = (parts[0] ?? "").trim().toLowerCase().replace(/[_]+/g, " ").replace(/\s+/g, " ");
  const args = templateArgs(parts.slice(1));
  const date = dateTemplate(name, args.positional);
  if (date) return date;
  const height = heightTemplate(name, args);
  if (height) return height;
  if (PASS_THROUGH.has(name)) return args.positional[0] ?? "";
  if (name === "lang") return args.positional[args.positional.length - 1] ?? "";
  if (name.startsWith("lang-")) return args.positional[0] ?? "";
  if (name === "nbsp") return " ";
  if (name === "ndash" || name === "en dash" || name === "spaced ndash" || name === "snd")
    return "–";
  if (name === "mdash" || name === "em dash") return "—";
  if (LIST_NAMES.has(name))
    return (args.positional[0] ?? "")
      .split("\n")
      .map((line) => line.replace(/^\s*\*+\s*/, "").trim())
      .filter(Boolean)
      .join("\n");
  if (ITEM_LIST_NAMES.has(name)) return args.positional.filter(Boolean).join("\n");
  return ""; // flags, footnotes, citations, parser functions, anything unknown
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  thinsp: " ",
};

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d{1,6});/g, (_, n: string) => {
      const code = Number(n);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n: string) => {
      const code = parseInt(n, 16);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

/** Wikitext of one parameter → plain text. Lines are separated by "\n" (from `<br>` and lists). */
export function plain(raw: string): string {
  let text = stripRefs(stripComments(raw));
  text = text.replace(/\[\[(?:File|Image|Category|Media):[^\]]*\]\]/gi, "");
  // [[target|label]] → label, [[target]] → target. Done before templates so pipes inside links never split arguments.
  text = text.replace(
    /\[\[:?([^[\]|]*)(?:\|([^[\]]*))?\]\]/g,
    (_, target: string, label?: string) => {
      const shown = (label ?? "").trim();
      return shown || target.replace(/#.*$/, "").trim();
    },
  );
  text = text
    .replace(/\[(?:https?:)?\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/\[(?:https?:)?\/\/\S+\]/g, "");
  for (let pass = 0; pass < 8 && text.includes("{{"); pass++) {
    const next = text.replace(/\{\{([^{}]*)\}\}/g, (_, inner: string) => expandTemplate(inner));
    if (next === text) break;
    text = next;
  }
  text = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:li|ul|ol|p|div)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/[{}[\]]/g, ""); // whatever is left of unbalanced markup
  text = decodeEntities(text).replace(/'{2,}/g, "");
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** The first `[[article|label]]` of a parameter: which Wikipedia article it links to and what it shows. */
export function firstLink(raw: string): { article: string; label: string } | null {
  const text = stripRefs(stripComments(raw));
  const m = /\[\[(?!(?:File|Image|Category|Media):)([^[\]|]+?)(?:\|([^[\]]*))?\]\]/i.exec(text);
  if (!m || m[1] === undefined) return null;
  const article = m[1].replace(/#.*$/, "").trim().replace(/_/g, " ");
  if (!article) return null;
  const label = (m[2] ?? "").trim() || article;
  return { article, label };
}

/* ------------------------------ value parsers ------------------------------ */

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function monthNumber(word: string): number {
  const key = word.toLowerCase().replace(/\.$/, "");
  const index = MONTHS.findIndex(
    (name) => name === key || (key.length >= 3 && name.startsWith(key)),
  );
  return index + 1; // 0 when unknown
}

/** "1992-06-15", "15 June 1992", "June 15, 1992", "June 1992", "1992" → ISO with "00" for unknown parts. */
export function parseDate(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m) return isoParts(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/.exec(t);
  if (m) {
    const month = monthNumber(m[2] ?? "");
    return month ? isoParts(Number(m[3]), month, Number(m[1])) : null;
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(t);
  if (m) {
    const month = monthNumber(m[1] ?? "");
    return month ? isoParts(Number(m[3]), month, Number(m[2])) : null;
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{4})\b/.exec(t);
  if (m) {
    const month = monthNumber(m[1] ?? "");
    return month ? isoParts(Number(m[2]), month, 0) : null;
  }
  m = /^(\d{4})\b/.exec(t);
  return m ? isoParts(Number(m[1]), 0, 0) : null;
}

/** "1.75 m", "175 cm", "5 ft 9 in", "175 سم", "1.75 م" → centimetres (rounded), or null. */
export function parseHeightCm(text: string | null | undefined): number | null {
  const t = (text ?? "").replace(/,/g, ".").toLowerCase();
  let m = /(\d(?:\.\d{1,3})?)\s*(?:m|م|متر)(?![a-z؀-ۿ])/.exec(t);
  if (m) return Math.round(Number(m[1]) * 100);
  m = /(\d{3}(?:\.\d)?)\s*(?:cm|سم)/.exec(t);
  if (m) return Math.round(Number(m[1]));
  m = /(\d)\s*(?:ft|feet|foot|')\s*(\d{1,2}(?:\.\d)?)?\s*(?:in|inch|inches|")?/.exec(t);
  if (m) return Math.round((Number(m[1]) * 12 + Number(m[2] ?? 0)) * 2.54);
  return null;
}

/** First whole number in the text ("1,234" counts as 1234), or null for "—", "?" and empty. */
export function parseCount(text: string | null | undefined): number | null {
  const m = /\d[\d,]*/.exec(text ?? "");
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ""));
  return Number.isSafeInteger(n) ? n : null;
}

/** "2017–", "2010–2012", "1998–99", "2015", "2011–present" → the years, with `open` for an unfinished stay. */
export function parseYears(
  text: string | null | undefined,
): { from: number; to: number | null; open: boolean } | null {
  const t = (text ?? "")
    .replace(/\(.*?\)/g, "")
    .replace(/[–—−‒]/g, "-")
    .trim();
  const m = /^(\d{4})(?:\s*-\s*(\d{4}|\d{2}|present|pres\.?|now|current)?)?/i.exec(t);
  if (!m || m[1] === undefined) return null;
  const from = Number(m[1]);
  if (!/-/.test(t.slice(0, m[0].length))) return { from, to: from, open: false };
  const end = m[2];
  if (!end || /^(?:present|pres|now|current)/i.test(end)) return { from, to: null, open: true };
  let to = Number(end);
  if (end.length === 2) {
    to = Math.floor(from / 100) * 100 + to;
    if (to < from) to += 100; // 1999–00
  }
  return { from, to, open: false };
}

const NOT_A_ROW = /^(?:career\s+)?total/i;

function rowOf(
  names: { team: string; years: string; caps: string; goals: string },
  params: Map<string, string>,
  index: number,
): InfoboxRow | null {
  const rawTeam = params.get(`${names.team}${index}`);
  if (!rawTeam) return null;
  const link = firstLink(rawTeam);
  const text = plain(rawTeam).split("\n")[0] ?? "";
  const loan = /^\s*(?:→|->|⇒)/.test(text) || /\bloan\b/i.test(text) || /\bloan\b/i.test(rawTeam);
  const name = (link?.label ?? text)
    .replace(/^\s*(?:→|->|⇒)\s*/, "")
    .replace(/\s*\((?:[^)]*\bloan\b[^)]*|on loan[^)]*)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || NOT_A_ROW.test(name)) return null;
  const years = parseYears(plain(params.get(`${names.years}${index}`) ?? ""));
  return {
    name,
    article: link?.article ?? null,
    from: years?.from ?? null,
    to: years?.to ?? null,
    open: years?.open ?? false,
    loan,
    caps: parseCount(plain(params.get(`${names.caps}${index}`) ?? "")),
    goals: parseCount(plain(params.get(`${names.goals}${index}`) ?? "")),
  };
}

function rowsOf(
  names: { team: string; years: string; caps: string; goals: string },
  params: Map<string, string>,
): InfoboxRow[] {
  let max = 0;
  const numbered = new RegExp(`^${names.team}(\\d{1,3})$`);
  for (const key of params.keys()) {
    const m = numbered.exec(key);
    if (m?.[1]) max = Math.max(max, Number(m[1]));
  }
  const rows: InfoboxRow[] = [];
  for (let i = 1; i <= Math.min(max, 80); i++) {
    const row = rowOf(names, params, i);
    if (row) rows.push(row);
  }
  return rows;
}

const SENIOR_EXCLUDED =
  /(?:\bu-?\s?\d{2}\b|\bunder[- ]?\d{2}\b|olympic|youth|junior|amateur|\bb\b|\bxi\b|militar|universiad|beach|futsal|reserve)/i;

/** True for the full national side, false for under-21, Olympic, B and similar teams. */
export function isSeniorTeam(row: Pick<InfoboxRow, "name" | "article">): boolean {
  return !SENIOR_EXCLUDED.test(row.name) && !SENIOR_EXCLUDED.test(row.article ?? "");
}

/** The senior national-team row (the one with most caps when several, e.g. a regional side too). */
export function seniorNational(facts: Pick<InfoboxFacts, "national">): InfoboxRow | null {
  const senior = facts.national.filter(isSeniorTeam);
  return [...senior].sort((a, b) => (b.caps ?? -1) - (a.caps ?? -1))[0] ?? null;
}

function nicknamesOf(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of plain(raw).split(/\n|;|\s\/\s|,(?![^(]*\))/)) {
    const name = piece
      .replace(/\(.*?\)/g, "")
      .replace(/^["“”'‘’«»\s]+|["“”'‘’«»\s.]+$/g, "")
      .trim();
    if (
      name.length < 2 ||
      name.length > 32 ||
      /^\d+$/.test(name) ||
      /^(?:see|from|former|known)\b/i.test(name)
    )
      continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length === 4) break;
  }
  return out;
}

function positionOf(raw: string | undefined): string | null {
  if (!raw) return null;
  const parts = plain(raw)
    .split(/\n|,|;|\s\/\s/)
    .map((part) => part.replace(/\(.*?\)/g, "").trim())
    .filter((part) => part.length > 1 && part.length < 40);
  const unique = [...new Map(parts.map((part) => [part.toLowerCase(), part])).values()].slice(0, 3);
  return unique.length ? unique.join(", ") : null;
}

/* ------------------------------ the infobox ------------------------------ */

const INFOBOX =
  /\{\{\s*infobox[ _]+(?:football[ _]+biography|football[ _]+player|footballer|soccer[ _]+player)\b/i;

/** The lead section of an article is a few kilobytes; anything beyond this is not one, and is never scanned. */
const MAX_WIKITEXT = 120_000;

/** The parameters of the football infobox in this wikitext (names lower-cased), or null when there is none. */
export function infoboxParams(wikitext: string): Map<string, string> | null {
  // References go first: a pipe inside "<ref>Smith | 2019</ref>" must not split a parameter in two.
  const cleaned = stripRefs(stripComments(wikitext.slice(0, MAX_WIKITEXT)));
  const start = cleaned.search(INFOBOX);
  if (start < 0) return null;
  const end = templateEnd(cleaned, start);
  const body = cleaned.slice(start + 2, end < 0 ? undefined : end - 2);
  const params = new Map<string, string>();
  for (const part of splitTop(body).slice(1)) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part
      .slice(0, eq)
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "");
    // A "=" that belongs to a nested template or link is not a parameter name.
    if (!key || /[{}[\]<>]/.test(key)) continue;
    if (!params.has(key)) params.set(key, part.slice(eq + 1).trim());
  }
  return params;
}

/** All facts of the football infobox in this wikitext, or null when the article has none. */
export function parseInfobox(wikitext: string): InfoboxFacts | null {
  if (typeof wikitext !== "string" || !wikitext) return null;
  const params = infoboxParams(wikitext);
  if (!params) return null;
  const text = (key: string) => {
    const raw = params.get(key);
    return raw ? plain(raw) : "";
  };

  const fullRaw = text("fullname").split("\n")[0]?.trim() ?? "";
  const fullName = /\S+\s+\S+/.test(fullRaw) && fullRaw.length <= 120 ? fullRaw : null;
  const place = text("birthplace").split("\n").join(", ");
  const heightText = text("height");
  const clubRaw = params.get("currentclub");
  const clubLink = clubRaw ? firstLink(clubRaw) : null;
  const clubName = (clubLink?.label ?? (clubRaw ? plain(clubRaw).split("\n")[0] : "")) || "";
  const notAClub = /^(?:free agent|retired|unattached|without club|none)\b/i;
  const number = /\b(\d{1,2})\b/.exec(text("clubnumber"))?.[1];
  const shirt = number !== undefined && Number(number) >= 1 ? Number(number) : null;

  return {
    fullName,
    birthDate: parseDate(text("birthdate")),
    deathDate: parseDate(text("deathdate")),
    birthPlace: place && place.length <= 120 ? place : null,
    heightCm: parseHeightCm(heightText),
    position: positionOf(params.get("position")),
    currentClub:
      clubName && !notAClub.test(clubName) && !notAClub.test(clubLink?.article ?? "")
        ? { name: clubName.trim(), article: clubLink?.article ?? null }
        : null,
    shirtNumber: shirt,
    nicknames: nicknamesOf(params.get("nickname")),
    clubs: rowsOf({ team: "clubs", years: "years", caps: "caps", goals: "goals" }, params),
    national: rowsOf(
      {
        team: "nationalteam",
        years: "nationalyears",
        caps: "nationalcaps",
        goals: "nationalgoals",
      },
      params,
    ),
  };
}

/* ------------------------------ the MediaWiki answer ------------------------------ */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * The lead-section wikitext inside the answer of `action=query&prop=revisions&rvslots=main&rvsection=0`.
 * Both answer formats are understood (a list of pages, or an object keyed by page id), and anything that is
 * not an article with a revision gives null.
 */
export function wikitextOf(answer: unknown): string | null {
  const pages =
    isRecord(answer) && isRecord(answer["query"]) ? answer["query"]["pages"] : undefined;
  const list: unknown[] = Array.isArray(pages)
    ? pages
    : isRecord(pages)
      ? Object.values(pages)
      : [];
  for (const page of list) {
    if (!isRecord(page) || page["missing"] === true || !Array.isArray(page["revisions"])) continue;
    const revision: unknown = page["revisions"][0];
    if (!isRecord(revision)) continue;
    const slots = revision["slots"];
    const main = isRecord(slots) ? slots["main"] : undefined;
    const content = isRecord(main)
      ? (main["content"] ?? main["*"])
      : (revision["content"] ?? revision["*"]);
    if (typeof content === "string" && content) return content;
  }
  return null;
}
