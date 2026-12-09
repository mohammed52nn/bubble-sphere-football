import type { SocialLink } from "./wikidata-extras";

export type { SocialLink };

export type Fame = "global" | "known" | "emerging" | "unknown";

export interface PlayerSeed {
  id: string;
  /** Wikidata item of this exact person: keeps namesakes (two Peles) apart through the whole pipeline. */
  qid?: string | null;
  wikiAr?: string | null;
  wikiEn?: string | null;
  /** Home-screen role; absent for search results. */
  role?: "player" | "keeper" | "coach";
  displayName: string; // Arabic display name
  latinName: string; // English/Latin name
  club: string | null;
  nationality: string | null;
  position: string | null;
  fame: Fame;
  reason: string | null;
  image: string | null;
  imageSource: string | null;
  imageKind: "photo" | "fallback";
  hasNews: boolean;
}

export interface CareerStep {
  period: string;
  club: string;
  note: string | null;
  /** Full dates from Wikidata (may be year-only, e.g. "2010-00-00"). */
  from?: string | null | undefined;
  to?: string | null | undefined;
  /** As recorded on the Wikidata club statement; the competition scope is not stated there. */
  matches?: number | null | undefined;
  goals?: number | null | undefined;
  logo?: string | null | undefined;
  /** English name and English Wikipedia article of the club: how two sources are known to mean the same club. */
  en?: string | null | undefined;
  article?: string | null | undefined;
}

/** How much people looked this player up on Wikipedia lately (public page reads, no key). */
export interface Attention {
  total: number;
  days: number;
  /** Daily reads, oldest first. */
  series: number[];
}

export interface NationalTeamRecord {
  name: string;
  matches: number | null;
  goals: number | null;
  period: string;
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  sourceUrl: string;
  publishedAt: string | null;
  summary: string | null;
  relevance: number;
  reliability: number;
}

export interface PlayerProfile {
  id: string;
  /** Logo of the current club (or last club when retired), when Wikimedia Commons has one. */
  clubLogo?: string | null | undefined;
  nationalTeam?: NationalTeamRecord | null | undefined;
  /** active / retired / deceased (retired is a careful guess from the career; deceased comes from Wikidata). */
  status?: "active" | "retired" | "deceased" | undefined;
  deathDate?: string | null | undefined;
  /** Last club of a retired or deceased player. */
  lastClub?: string | null | undefined;
  lastYear?: number | null | undefined;
  role?: "player" | "keeper" | "coach";
  fullName: string | null;
  displayName: string;
  latinName: string;
  nationality: string | null;
  birthDate: string | null;
  age: number | null;
  club: string | null;
  position: string | null;
  preferredFoot: string | null;
  shirtNumber: string | null;
  height: string | null;
  marketValue: string | null;
  rating: string | null;
  bio: string | null;
  career: CareerStep[];
  achievements: string[];
  stats: { label: string; value: string }[];
  image: string | null;
  imageSource: string | null;
  imageKind: "photo" | "fallback";
  news: NewsItem[];
  sources: { label: string; url: string }[];
  confidence: number;
  /** More facts, all optional: older saved profiles simply lack them. */
  birthPlace?: string | null | undefined;
  nicknames?: string[] | undefined;
  weight?: string | null | undefined;
  /** League of the current club. */
  league?: string | null | undefined;
  /** Every position he is said to play, the most specific first. */
  positions?: string[] | undefined;
  socials?: SocialLink[] | undefined;
  attention?: Attention | null | undefined;
  /** How many facts two or more independent sources were compared on, and on how many they agreed. */
  verification?: { checked: number; agreed: number } | undefined;
  lastUpdated: string;
}

export interface DiscoveryResult {
  players: PlayerSeed[];
  interpretation: string | null;
  degraded: boolean;
  researchSources?: { label: string; url: string }[];
}

export const UNAVAILABLE = "غير متوفر من مصدر موثوق.";
