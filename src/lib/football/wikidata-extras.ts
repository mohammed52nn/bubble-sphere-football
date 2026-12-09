/**
 * More facts from the Wikidata item a profile already downloads (CC0, no key): birth place, nicknames,
 * birth name, weight, every position, the league of the current club, official social accounts and the
 * honours with the years they were won. Pure: it only reads entity JSON that was fetched elsewhere.
 *
 * Wikidata values are untrusted text: every account name is checked against the exact shape the service
 * allows before a link is built from it, and links only ever point at fixed, well-known hosts.
 */

export interface WdSnak {
  datavalue?: { value?: unknown };
}
export interface WdStatement {
  rank?: string;
  mainsnak?: WdSnak;
  qualifiers?: Record<string, WdSnak[]>;
}
export interface WdEntity {
  labels?: Record<string, { value: string }>;
  claims?: Record<string, WdStatement[]>;
  sitelinks?: Record<string, { title?: string }>;
}
export type WdEntities = Record<string, WdEntity | undefined>;

export type SocialKind = "x" | "instagram" | "facebook" | "tiktok" | "youtube" | "website";

export interface SocialLink {
  kind: SocialKind;
  /** Arabic name of the service. */
  label: string;
  /** "@name" for accounts, the host for a website. */
  handle: string;
  url: string;
}

export interface Honour {
  name: string;
  /** Years it was won, oldest first (empty when Wikidata gives none). */
  years: number[];
}

export interface WikidataExtras {
  /** "طنطا، مصر". */
  birthPlace: string | null;
  nicknames: string[];
  /** Birth name as written on Wikidata (Arabic when there is one, else Latin). */
  birthName: string | null;
  weightKg: number | null;
  /** Every position Wikidata lists, as labelled (Arabic first). */
  positions: string[];
  /** League of the current club. */
  league: string | null;
  socials: SocialLink[];
  honours: Honour[];
  female: boolean;
}

const live = (entity: WdEntity | undefined, property: string): WdStatement[] =>
  (entity?.claims?.[property] ?? []).filter((statement) => statement.rank !== "deprecated");

/** Preferred statements first, then the rest in their given order. */
const ranked = (entity: WdEntity | undefined, property: string): WdStatement[] => {
  const all = live(entity, property);
  return [
    ...all.filter((s) => s.rank === "preferred"),
    ...all.filter((s) => s.rank !== "preferred"),
  ];
};

const valueOf = (snak: WdSnak | undefined): unknown => snak?.datavalue?.value;
const idOf = (value: unknown): string | null =>
  value && typeof value === "object" && "id" in value && typeof value.id === "string"
    ? value.id
    : null;
const textOf = (value: unknown): string | null => (typeof value === "string" ? value : null);

const monolingual = (value: unknown): { text: string; language: string } | null => {
  if (!value || typeof value !== "object") return null;
  const { text, language } = value as { text?: unknown; language?: unknown };
  return typeof text === "string" && typeof language === "string" ? { text, language } : null;
};

const labelIn = (entities: WdEntities, ref: string | null): string | null =>
  ref
    ? (entities[ref]?.labels?.["ar"]?.value ?? entities[ref]?.labels?.["en"]?.value ?? null)
    : null;

/* ------------------------------ social accounts ------------------------------ */

const ACCOUNTS: readonly {
  kind: Exclude<SocialKind, "website">;
  property: string;
  label: string;
  pattern: RegExp;
  url: (name: string) => string;
  handle: (name: string) => string;
}[] = [
  {
    kind: "x",
    property: "P2002",
    label: "إكس (تويتر)",
    pattern: /^[A-Za-z0-9_]{1,15}$/,
    url: (name) => `https://x.com/${name}`,
    handle: (name) => `@${name}`,
  },
  {
    kind: "instagram",
    property: "P2003",
    label: "إنستغرام",
    pattern: /^[A-Za-z0-9._]{1,30}$/,
    url: (name) => `https://www.instagram.com/${name}/`,
    handle: (name) => `@${name}`,
  },
  {
    kind: "facebook",
    property: "P2013",
    label: "فيسبوك",
    pattern: /^[A-Za-z0-9.\-]{5,80}$/,
    url: (name) => `https://www.facebook.com/${name}`,
    handle: (name) => name,
  },
  {
    kind: "tiktok",
    property: "P7085",
    label: "تيك توك",
    pattern: /^[A-Za-z0-9._]{2,24}$/,
    url: (name) => `https://www.tiktok.com/@${name}`,
    handle: (name) => `@${name}`,
  },
  {
    kind: "youtube",
    property: "P2397",
    label: "يوتيوب",
    pattern: /^UC[A-Za-z0-9_-]{22}$/,
    url: (name) => `https://www.youtube.com/channel/${name}`,
    handle: () => "YouTube",
  },
];

/** The official website, only when it is a plain http(s) address with a real host and no login in it. */
export function safeWebsite(raw: string | null): { url: string; host: string } | null {
  if (!raw || raw.length > 200) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !url.hostname.includes(".")) return null;
    return { url: url.toString(), host: url.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}

/** Official accounts listed on Wikidata, one per service, each checked against the shape that service allows. */
export function socialLinks(player: WdEntity): SocialLink[] {
  const out: SocialLink[] = [];
  for (const account of ACCOUNTS) {
    for (const statement of ranked(player, account.property)) {
      const raw = textOf(valueOf(statement.mainsnak))?.trim().replace(/^@/, "");
      if (raw && account.pattern.test(raw)) {
        out.push({
          kind: account.kind,
          label: account.label,
          handle: account.handle(raw),
          url: account.url(raw),
        });
        break;
      }
    }
  }
  for (const statement of ranked(player, "P856")) {
    const site = safeWebsite(textOf(valueOf(statement.mainsnak)));
    if (site) {
      out.push({ kind: "website", label: "الموقع الرسمي", handle: site.host, url: site.url });
      break;
    }
  }
  return out;
}

/* ------------------------------ names, body, positions ------------------------------ */

const LANGUAGE_ORDER = ["ar", "en"];
const languageRank = (language: string) => {
  const index = LANGUAGE_ORDER.indexOf(language);
  return index < 0 ? LANGUAGE_ORDER.length : index;
};

/** Nicknames ("الملك المصري"), Arabic first, at most three. */
export function nicknamesOf(player: WdEntity): string[] {
  const names = live(player, "P1449")
    .map((statement) => monolingual(valueOf(statement.mainsnak)))
    .filter((name): name is { text: string; language: string } => name !== null)
    .sort((a, b) => languageRank(a.language) - languageRank(b.language))
    .map((name) => name.text.trim())
    .filter((text) => text.length >= 2 && text.length <= 32);
  const seen = new Set<string>();
  return names
    .filter((text) => {
      const key = text.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}

/** Birth name ("Mohamed Salah Hamed Mahrous Ghaly"): Arabic when there is one; a single word tells nothing new. */
export function birthNameOf(player: WdEntity): string | null {
  const names = live(player, "P1477")
    .map((statement) => monolingual(valueOf(statement.mainsnak)))
    .filter((name): name is { text: string; language: string } => name !== null)
    .sort((a, b) => languageRank(a.language) - languageRank(b.language));
  for (const name of names) {
    const text = name.text.trim();
    if (/\S+\s+\S+/.test(text) && text.length <= 120) return text;
  }
  return null;
}

const KILOGRAM = "Q11570";
const GRAM = "Q41803";
const POUND = "Q100995";

/** Mass in kilograms (units converted), or null when it is not a footballer's weight. */
export function weightKgOf(player: WdEntity): number | null {
  for (const statement of ranked(player, "P2067")) {
    const value = valueOf(statement.mainsnak);
    if (!value || typeof value !== "object" || !("amount" in value)) continue;
    const amount = Number((value as { amount: unknown }).amount);
    const unit = String((value as { unit?: unknown }).unit ?? "");
    const kg = unit.endsWith(`/${KILOGRAM}`)
      ? amount
      : unit.endsWith(`/${GRAM}`)
        ? amount / 1000
        : unit.endsWith(`/${POUND}`)
          ? amount * 0.45359237
          : NaN;
    if (Number.isFinite(kg) && kg >= 40 && kg <= 140) return Math.round(kg);
  }
  return null;
}

/* ------------------------------ honours ------------------------------ */

const yearOf = (value: unknown): number | null => {
  const time =
    value && typeof value === "object" && "time" in value
      ? (value as { time: unknown }).time
      : null;
  const m = typeof time === "string" ? /^[+-]?(\d{4})/.exec(time) : null;
  const year = m?.[1] ? Number(m[1]) : NaN;
  return Number.isInteger(year) && year >= 1870 && year <= 2100 ? year : null;
};

/** Honours grouped by name, each with the years Wikidata records (qualifier "point in time"). */
export function honoursOf(player: WdEntity, entities: WdEntities): Honour[] {
  const byName = new Map<string, Set<number>>();
  for (const statement of live(player, "P166")) {
    const name = labelIn(entities, idOf(valueOf(statement.mainsnak)))?.trim();
    if (!name) continue;
    const years = byName.get(name) ?? new Set<number>();
    for (const qualifier of statement.qualifiers?.["P585"] ?? []) {
      const year = yearOf(valueOf(qualifier));
      if (year !== null) years.add(year);
    }
    byName.set(name, years);
  }
  return [...byName].map(([name, years]) => ({ name, years: [...years].sort((a, b) => a - b) }));
}

/** "الكرة الذهبية (2019، 2021)"; a long list is summarised: "الدوري الإسباني (10 مرات: 2009–2021)". */
export function honourLabel(honour: Honour): string {
  const { name, years } = honour;
  if (years.length === 0) return name;
  if (years.length <= 6) return `${name} (${years.join("، ")})`;
  return `${name} (${years.length} مرات: ${years[0]}–${years[years.length - 1]})`;
}

/* ------------------------------ everything together ------------------------------ */

/**
 * Wikidata items this player's extras need labels for beyond the ones already downloaded: the country of
 * the birth place and the league of the club. One more request for all of them, never one per item.
 */
export function secondHopIds(
  player: WdEntity,
  entities: WdEntities,
  clubId: string | null,
): string[] {
  const ids = new Set<string>();
  const placeId = idOf(valueOf(ranked(player, "P19")[0]?.mainsnak));
  const country = idOf(valueOf(ranked(entities[placeId ?? ""], "P17")[0]?.mainsnak));
  if (country && !entities[country]) ids.add(country);
  const league = idOf(valueOf(ranked(entities[clubId ?? ""], "P118")[0]?.mainsnak));
  if (league && !entities[league]) ids.add(league);
  return [...ids].filter((id) => /^Q\d+$/.test(id));
}

const FEMALE = "Q6581072";

/** `entities` holds every item downloaded so far (first and second hop). */
export function extractExtras(
  player: WdEntity,
  entities: WdEntities,
  clubId: string | null,
): WikidataExtras {
  const placeId = idOf(valueOf(ranked(player, "P19")[0]?.mainsnak));
  const place = labelIn(entities, placeId);
  const country = labelIn(
    entities,
    idOf(valueOf(ranked(entities[placeId ?? ""], "P17")[0]?.mainsnak)),
  );
  const league = labelIn(
    entities,
    idOf(valueOf(ranked(entities[clubId ?? ""], "P118")[0]?.mainsnak)),
  );
  const positions = [
    ...new Set(
      live(player, "P413")
        .map((statement) => labelIn(entities, idOf(valueOf(statement.mainsnak))))
        .filter((label): label is string => label !== null),
    ),
  ];
  return {
    birthPlace: place ? (country && country !== place ? `${place}، ${country}` : place) : null,
    nicknames: nicknamesOf(player),
    birthName: birthNameOf(player),
    weightKg: weightKgOf(player),
    positions,
    league,
    socials: socialLinks(player),
    honours: honoursOf(player, entities),
    female: live(player, "P21").some((statement) => idOf(valueOf(statement.mainsnak)) === FEMALE),
  };
}
