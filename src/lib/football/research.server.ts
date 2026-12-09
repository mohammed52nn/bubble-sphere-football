import { coachClubOf, engineSearch, resolveHomePerson, type EngineResult } from "./search-engine.server";
import { HOME_POOL, pickHome } from "./home-pool";
import { rosterMatches, shuffled } from "./query-classify";
import { ROSTER } from "./roster";
import { packFor } from "./player-pack";
import { sitelinkTitles, wikidataFacts } from "./wikidata-facts.server";
import { infoboxFor } from "./infobox.server";
import type { InfoboxFacts } from "./infobox";
import { attentionFor } from "./popularity.server";
import { mergeProfile } from "./profile-merge";
import { profileSummary } from "./profile-summary";
import { birthDatesAgree } from "./reconcile";
import { cacheGet, cacheSet, cached } from "./cache.server";
import { deriveStatus, yearsBetween } from "./player-status";
import { fetchArticles } from "./news.server";
import { resolvePortrait } from "./wikipedia.server";
import type { Attention, CareerStep, DiscoveryResult, NewsItem, PlayerProfile, PlayerSeed } from "./types";
import { aiFallbackSearch, aiProfileSummary } from "./ai-fallback.server";
import { needsProfileSummary } from "./tiered-research.server";
import { searchPlayers } from "./name-search.server";



function slug(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Seed id: the name, plus the Wikidata item when known so two players named alike never collide. */
export function seedId(latinName: string, qid?: string | null) {
  return qid ? `${slug(latinName)}-${qid.toLowerCase()}` : slug(latinName);
}

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /^(غير متوفر|unknown|n\/a|null|-)$/i.test(trimmed)) return null;
  return trimmed;
}

interface DiscoveryRaw {
  interpretation?: string;
  players?: {
    role?: "player" | "keeper" | "coach" | undefined;
    qid?: string | undefined;
    wikiAr?: string | undefined;
    wikiEn?: string | undefined;
    displayName?: string | undefined;
    latinName?: string | undefined;
    club?: string | null | undefined;
    nationality?: string | undefined;
    position?: string | undefined;
    fame?: PlayerSeed["fame"] | undefined;
    reason?: string | undefined;
  }[];
}

async function enrich(raw: NonNullable<DiscoveryRaw["players"]>[number]): Promise<PlayerSeed | null> {
  const latinName = clean(raw.latinName);
  const displayName = clean(raw.displayName) ?? latinName;
  if (!latinName || !displayName) return null;
  // A known person (qid) gets ONLY their own pages; guessing by name could pick a namesake's photo.
  const portrait =
    raw.qid && !raw.wikiAr && !raw.wikiEn
      ? null
      : await resolvePortrait(latinName, displayName, { ar: raw.wikiAr, en: raw.wikiEn }).catch(() => null);
  const pack = packFor(latinName);
  return {
    id: seedId(latinName, raw.qid),
    ...(raw.role ? { role: raw.role } : {}),
    qid: raw.qid ?? null,
    wikiAr: raw.wikiAr ?? null,
    wikiEn: raw.wikiEn ?? null,
    displayName,
    latinName,
    club: clean(raw.club),
    nationality: clean(raw.nationality) ?? pack?.nationality ?? null,
    position: raw.role === "coach" ? "مدرب" : clean(raw.position) ?? pack?.position ?? null,
    fame: raw.fame ?? "known",
    reason: clean(raw.reason),
    image: portrait?.image ?? null,
    imageSource: portrait?.imageSource ?? null,
    imageKind: portrait?.image ? "photo" : "fallback",
    hasNews: false,
  };
}

/** AI unavailable (e.g. no credits): real players from the fixed roster, no invented clubs. */
async function rosterFallback(query: string | null, exclude: string[]): Promise<DiscoveryResult> {
  const q = query?.trim() ?? "";
  const skip = new Set(exclude);
  let pool = ROSTER.filter((p) => !skip.has(slug(p.latinName)));
  // Forgiving match: accents, hamza and word order do not matter ("mbappe", "ارلينغ هالاند").
  if (q) pool = rosterMatches(pool, q);
  pool = shuffled(pool).slice(0, 8);
  const seeds = await Promise.all(
    pool.map((p) =>
      enrich({ latinName: p.latinName, displayName: p.displayName, fame: "known" } as never),
    ),
  );
  return {
    players: seeds.filter((s): s is PlayerSeed => s !== null),
    interpretation: null,
    degraded: true,
  };
}

/** Home screen: 9 players + 1 goalkeeper + 1 coach, random, each pinned to one Wikidata person. */
async function homeSeeds(exclude: string[]): Promise<DiscoveryResult> {
  const skip = new Set(exclude);
  const everyone = [...HOME_POOL.player, ...HOME_POOL.keeper, ...HOME_POOL.coach];
  const picks = pickHome(new Set(everyone.filter((p) => skip.has(slug(p.latinName))).map((p) => p.latinName)));
  const seeds = await Promise.all(
    picks.map(async (p) => {
      const identity = await Promise.race([
        resolveHomePerson(p.latinName, p.role).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 12000)),
      ]);
      return enrich({
        latinName: p.latinName,
        displayName: p.displayName,
        role: p.role,
        fame: "known",
        club: identity?.club ?? null,
        qid: identity?.qid,
        wikiAr: identity?.wikiAr ?? undefined,
        wikiEn: identity?.wikiEn ?? undefined,
      });
    }),
  );
  const players = seeds.filter((s): s is PlayerSeed => s !== null);
  return players.length ? { players, interpretation: null, degraded: false } : rosterFallback(null, exclude);
}

export async function discover(query: string | null, exclude: string[], options: { freeOnly?: boolean } = {}): Promise<DiscoveryResult> {
  if (!query?.trim()) return homeSeeds(exclude);
  // Known roster names survive upstream outages without spending AI credits.
  const free = async (text: string): Promise<EngineResult | null> => {
    const answer = await engineSearch(text).catch(() => null);
    if (answer?.hits.length) return answer;
    const matches = rosterMatches(ROSTER, text);
    return matches.length ? { hits: matches.map(p => ({ ...p, club: null })), interpretation: "عرضنا اللاعبين المطابقين للاسم." } : null;
  };
  // freeOnly: pickers that search while the person types (the player comparison) never reach the AI fallback.
  const result = await searchPlayers(query, { free, ai: aiFallbackSearch }, options.freeOnly === true);
  if (result?.hits.length) {
    const skip = new Set(exclude);
    const fresh = result.hits.filter(p => !skip.has(seedId(p.latinName, p.qid)));
    const missing = fresh.filter(p => p.qid && !p.wikiAr && !p.wikiEn).map(p => p.qid as string);
    const titles = missing.length ? await sitelinkTitles(missing).catch(() => ({})) as Record<string, { ar: string | null; en: string | null }> : {};
    const seeds = await Promise.all(fresh.map(p => {
      const t = p.qid ? titles[p.qid] : undefined;
      return enrich(t ? { ...p, ...(t.ar ? { wikiAr: t.ar } : {}), ...(t.en ? { wikiEn: t.en } : {}) } : p);
    }));
    return { players: seeds.filter((p): p is PlayerSeed => p !== null), interpretation: result.interpretation, degraded: false, ...(result.researchSources ? { researchSources: result.researchSources } : {}) };
  }
  const fallback = await rosterFallback(query, exclude);
  return { ...fallback, interpretation: fallback.players.length ? "عرضنا اللاعبين المطابقين للاسم." : "لم نجد نتيجة مؤكدة لهذا البحث الآن؛ جرّب الاسم الكامل أو أعد المحاولة." };
}

async function buildNews(arabicName: string, latinName: string, refresh: boolean): Promise<NewsItem[]> {
  const articles = await fetchArticles(arabicName, latinName, refresh).catch(() => []);
  return articles.map((a, index) => ({ ...a, id: `${slug(latinName)}-${index}`, summary: null, relevance: 0.5, reliability: 0.5 }));
}

/** Age today, or age at death when a death date is known (legends are older than 70). */
function ageFrom(birthDate: string | null, deathDate: string | null = null): number | null {
  const end = deathDate && !Number.isNaN(Date.parse(deathDate)) ? new Date(deathDate) : new Date();
  const age = yearsBetween(birthDate, end);
  return age !== null && age > 12 && age < 110 ? age : null;
}

/**
 * What the English Wikipedia article adds to Wikidata: its infobox (a second opinion on birth, height, position, club
 * and number, plus appearances for every club) and how much people read it lately. Both are optional and cached; a
 * failure never fails the profile. Without an article title nothing is requested.
 */
export async function wikipediaEvidence(
  title: string | null | undefined,
  refresh: boolean,
  coach: boolean,
  loaders: WikipediaLoaders,
): Promise<{ infobox: InfoboxFacts | null; attention: Attention | null }> {
  if (!title) return { infobox: null, attention: null };
  const [infobox, attention] = await Promise.all([
    // The infobox describes the playing career, so a coach's profile does not read it.
    coach ? Promise.resolve(null) : loaders.infobox(title, refresh).catch(() => null),
    loaders.attention(title).catch(() => null),
  ]);
  return { infobox, attention };
}

/** The two Wikipedia lookups, replaceable so tests never touch the network. */
export interface WikipediaLoaders {
  infobox: (title: string, refresh: boolean) => Promise<InfoboxFacts | null>;
  attention: (title: string) => Promise<Attention | null>;
}
const liveLoaders: WikipediaLoaders = {
  infobox: (title, refresh) => infoboxFor(title, refresh),
  attention: (title) => attentionFor(title),
};

/** The clubs of a career in order, without repeats and without the loan mark. */
const careerClubs = (career: readonly CareerStep[]) =>
  [...new Set(career.map((step) => step.club.replace(/\s*\(إعارة\)\s*$/, "").trim()).filter(Boolean))];

export async function profileFor(
  args: {
    latinName: string;
    displayName: string;
    qid?: string | undefined;
    role?: "player" | "keeper" | "coach" | undefined;
    refresh?: boolean;
  },
  loaders: WikipediaLoaders = liveLoaders,
): Promise<PlayerProfile> {
  const key = `profile:${seedId(args.latinName, args.qid)}`;
  // Keep the last good profile: a failed refresh must never wipe known details.
  const previous = cacheGet<PlayerProfile>(`${key}:last`) ?? cacheGet<PlayerProfile>(key);

  return cached<PlayerProfile>(key, 30 * 60 * 1000, async () => {
    // With a known person (qid) everything comes from that one Wikidata item and its own pages.
    const newsPromise = buildNews(args.displayName, args.latinName, args.refresh === true);
    const facts = await wikidataFacts(args.latinName, args.refresh, args.qid).catch(() => null);
    // The built-in pack is matched by name: drop it when its birth date contradicts the person we resolved.
    const byName = packFor(args.latinName);
    // A year-only date on Wikidata fits the pack's full date of that year: only a real contradiction drops the pack.
    const pack = byName && facts?.birthDate && byName.birthDate && !birthDatesAgree(byName.birthDate, facts.birthDate) ? null : byName;
    const coach = args.role === "coach";
    const coachClub = coach && args.qid ? await coachClubOf(args.qid).catch(() => null) : null;
    const [portrait, news, wiki] = await Promise.all([
      (args.qid && !facts
        ? Promise.resolve(null)
        : resolvePortrait(args.latinName, args.displayName, facts?.titles)
      ).catch(() => null),
      newsPromise,
      wikipediaEvidence(facts?.titles.en, args.refresh === true, coach, loaders),
    ]);
    // The hidden comparison: every source votes on every fact, the most probable value wins, and what agreed is counted.
    const merged = mergeProfile({ facts, pack, previous, infobox: wiki.infobox, coach });
    const ai: Record<string, unknown> = {
      fullName: merged.fullName,
      birthDate: merged.birthDate,
      nationality: pack?.nationality ?? facts?.nationality ?? previous?.nationality,
      position: coach ? "مدرب" : merged.position,
      height: merged.height,
      // Live club first; if open data is busy, the pack's still-open career stint (e.g. "2021–") keeps the field filled.
      club: coach ? coachClub : merged.club,
      preferredFoot: pack?.foot ?? facts?.foot ?? previous?.preferredFoot,
      shirtNumber: merged.shirtNumber,
      bio: pack?.bio ?? portrait?.bio ?? previous?.bio,
      career: merged.career ?? (facts?.career.length ? facts.career : pack?.career ?? previous?.career),
      achievements: pack?.achievements.length ? pack.achievements : facts?.achievements.length ? facts.achievements : previous?.achievements,
      confidence: merged.confidence,
    };
    const sources = [...(previous?.sources ?? [])];
    if (facts) sources.push({ label: "ويكي بيانات", url: `https://www.wikidata.org/wiki/${facts.qid}` });
    if (pack) sources.push({ label: "المعلومات الأساسية — ويكيبيديا", url: `https://en.wikipedia.org/wiki/${encodeURIComponent(args.latinName.replace(/ /g, '_'))}` });
    if (merged.usedInfobox && facts?.titles.en) sources.push({ label: "صندوق المعلومات — ويكيبيديا", url: `https://en.wikipedia.org/wiki/${encodeURIComponent(facts.titles.en.replace(/ /g, '_'))}` });
    const birthDate = clean(ai["birthDate"]);
    const finalCareer = Array.isArray(ai["career"]) ? (ai["career"] as CareerStep[]) : [];
    const careerSteps = finalCareer.map((s) => ({ period: s.period, club: s.club }));
    const standing = deriveStatus({
      deathDate: facts?.deathDate ?? null,
      birthDate,
      club: coach ? null : clean(ai["club"]),
      career: careerSteps,
      coach,
    });
    const inactive = standing.status !== "active";

    if (portrait?.pageUrl) sources.push({ label: "ويكيبيديا", url: portrait.pageUrl });

    const existingBio = clean(ai["bio"]) ?? portrait?.bio ?? null;
    let extraBio: string | null = null;
    if (needsProfileSummary(!!pack, existingBio, !!facts && !!(facts.nationality || facts.position || facts.career.length))) {
      // Written from the verified facts, free and instant. The AI is asked only when the facts are too thin for that.
      extraBio = coach ? null : profileSummary({
        name: args.displayName,
        female: facts?.extras?.female === true,
        status: standing.status,
        nationality: clean(ai["nationality"]),
        position: clean(ai["position"]),
        birthDate,
        birthPlace: merged.birthPlace,
        deathDate: facts?.deathDate ?? null,
        club: inactive ? null : clean(ai["club"]),
        lastClub: inactive ? standing.lastClub : null,
        league: merged.league,
        shirtNumber: clean(ai["shirtNumber"]),
        nickname: merged.nicknames[0] ?? null,
        clubs: careerClubs(finalCareer),
        national: merged.nationalTeam,
        honours: Array.isArray(ai["achievements"]) ? (ai["achievements"] as unknown[]).map((item) => clean(item)).filter((item): item is string => item !== null) : [],
      });
      extraBio ??= await aiProfileSummary(seedId(args.latinName, args.qid), {
        name: args.displayName, birthDate, nationality: facts?.nationality,
        position: facts?.position, career: careerSteps,
      });
    }
    const result: PlayerProfile = {
      id: seedId(args.latinName, args.qid),
      ...(args.role ? { role: args.role } : {}),
      fullName: clean(ai["fullName"]),
      displayName: clean(ai["displayName"]) ?? args.displayName,
      latinName: clean(ai["latinName"]) ?? args.latinName,
      nationality: clean(ai["nationality"]),
      birthDate,
      age: ageFrom(birthDate, facts?.deathDate ?? null),
      club: inactive ? null : clean(ai["club"]),
      status: standing.status,
      deathDate: facts?.deathDate ?? null,
      clubLogo: coach ? null : facts?.clubLogo ?? null,
      nationalTeam: coach ? null : merged.nationalTeam,
      lastClub: inactive ? standing.lastClub : null,
      lastYear: inactive ? standing.lastYear : null,
      position: clean(ai["position"]),
      preferredFoot: coach ? null : clean(ai["preferredFoot"]),
      shirtNumber: coach ? null : clean(ai["shirtNumber"]),
      height: clean(ai["height"]),
      marketValue: clean(ai["marketValue"]),
      rating: clean(ai["rating"]),
      // Arabic AI bio first; the Wikipedia summary is a fallback (may be English).
      bio: existingBio ?? extraBio,
      career: Array.isArray(ai["career"])
        ? (ai["career"] as CareerStep[])
            .map((step) => ({
              period: clean(step.period) ?? "",
              club: clean(step.club) ?? "",
              note: clean(step.note),
              from: step.from ?? null,
              to: step.to ?? null,
              matches: typeof step.matches === "number" ? step.matches : null,
              goals: typeof step.goals === "number" ? step.goals : null,
              logo: step.logo ?? null,
            }))
            .filter((step) => step.club)
        : [],
      achievements: Array.isArray(ai["achievements"])
        ? (ai["achievements"] as unknown[])
            .map((item) => clean(item))
            .filter((item): item is string => item !== null)
        : [],
      stats: Array.isArray(ai["stats"])
        ? (ai["stats"] as { label?: string; value?: string }[])
            .map((stat) => ({ label: clean(stat.label) ?? "", value: clean(stat.value) ?? "" }))
            .filter((stat) => stat.label && stat.value)
        : [],
      image: portrait?.image ?? previous?.image ?? null,
      imageSource: portrait?.imageSource ?? previous?.imageSource ?? null,
      imageKind: portrait?.image || previous?.image ? "photo" : "fallback",
      news: news.length ? news : previous?.news ?? [],
      sources: [...new Map(sources.map(s => [s.url, s])).values()],
      confidence:
        typeof ai["confidence"] === "number" ? Math.min(1, Math.max(0, ai["confidence"])) : 0.6,
      birthPlace: merged.birthPlace,
      nicknames: merged.nicknames,
      weight: coach ? null : merged.weight,
      league: coach || inactive ? null : merged.league,
      positions: coach ? [] : merged.positions,
      socials: merged.socials,
      attention: wiki.attention ?? previous?.attention ?? null,
      verification: merged.verification,
      lastUpdated: new Date().toISOString(),
    };
    cacheSet(`${key}:last`, result, 7 * 86400000);
    return result;
  }, args.refresh === true);
}
