/** Self-sufficient search engine: Wikidata + fixed keyword tables. No AI credits needed. */
import { cacheGet, cacheSet, cached } from "./cache.server";
import { isClearWinner, nameTokens, notableNamesakes, rankCandidates, type Candidate, type Channel, type Ranked } from "./candidate-score";
import { classifyQuery, cleanLabel, normAr, pickPrimary, plainTerms, shuffled, shuffleTop, spellingVariants, type PositionDef } from "./query-classify";
import { packFor } from "./player-pack";
import { pageviewsFor, viewsByQid } from "./popularity.server";
import { articleKey, rankByViews } from "./pageviews";
import { ROSTER } from "./roster";
import { wikiFetch } from "./wiki-fetch.server";


export interface EngineHit {
  latinName: string;
  displayName: string;
  club: string | null;
  qid?: string | undefined;
  wikiAr?: string;
  wikiEn?: string;
}

export interface EngineResult {
  hits: EngineHit[];
  interpretation: string;
  researchSources?: { label: string; url: string }[];
}

async function getJson(url: string, timeout = 15000): Promise<any> {
  const res = await wikiFetch(url, { timeout, accept: "application/sparql-results+json, application/json" });
  if (!res.ok) throw new Error(`wikidata_${res.status}`);
  return res.json();
}

async function sparql(query: string, timeout = 15000): Promise<Record<string, string>[]> {
  const data = await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, timeout);
  return ((data.results?.bindings ?? []) as Record<string, { value: string }>[]).map((row) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.value])),
  );
}

const LABELS = `OPTIONAL { ?p rdfs:label ?en FILTER(lang(?en)="en") }
  OPTIONAL { ?p rdfs:label ?ar FILTER(lang(?ar)="ar") }`;

function toHits(rows: Record<string, string>[]): EngineHit[] {
  const seen = new Set<string>();
  const hits: EngineHit[] = [];
  for (const r of rows) {
    const latin = r["en"];
    const person = r["p"];
    if (!latin || !person || seen.has(person)) continue;
    seen.add(person);
    const known = ROSTER.find(p => p.latinName.toLowerCase() === latin.toLowerCase());
    hits.push({
      latinName: known?.latinName ?? cleanLabel(latin),
      displayName: known?.displayName ?? cleanLabel(r["ar"] ?? latin),
      club: r["teamL"] ?? null,
      qid: person.split("/").pop(),
    });
  }
  return hits;
}

/** SPARQL lines that keep only players whose Wikidata position label matches (e.g. "forward|striker|winger"). */
const positionFilter = (position?: PositionDef | null) =>
  position ? `?p wdt:P413 ?pos . ?pos rdfs:label ?posL FILTER(LANG(?posL)="en" && REGEX(?posL, "${position.wikidataPattern}", "i"))` : "";

/** Current squad (stints without end date, started recently), most notable first. */
async function squadOf(clubQid: string, limit = 9, position?: PositionDef | null): Promise<EngineHit[]> {
  const rows = await sparql(`SELECT ?p ?en ?ar ?links ?teamL WHERE {
    ?p p:P54 ?st . ?st ps:P54 wd:${clubQid} . FILTER NOT EXISTS { ?st pq:P582 ?e }
    OPTIONAL { ?st pq:P580 ?start } FILTER(!BOUND(?start) || ?start <= NOW())
    FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank }
    ?p wdt:P106 wd:Q937857 ; wdt:P569 ?dob FILTER(YEAR(?dob) >= ${new Date().getUTCFullYear() - 40})
    ?p wikibase:sitelinks ?links .
    ${positionFilter(position)}
    OPTIONAL { wd:${clubQid} rdfs:label ?teamL FILTER(lang(?teamL)="ar") }
    ${LABELS} } ORDER BY DESC(?links) LIMIT ${limit + 3}`);
  return toHits(rows).slice(0, limit);
}

async function leaguePlayers(leagueQid: string, position?: PositionDef | null): Promise<EngineHit[]> {
  const rows = await sparql(`SELECT ?p ?en ?ar ?links ?teamL WHERE {
    ?team wdt:P118 wd:${leagueQid} . ?p p:P54 ?st . ?st ps:P54 ?team . FILTER NOT EXISTS { ?st pq:P582 ?e }
    OPTIONAL { ?st pq:P580 ?start } FILTER(!BOUND(?start) || ?start <= NOW())
    FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank }
    ?p wdt:P106 wd:Q937857 ; wikibase:sitelinks ?links . FILTER(?links > ${position ? 8 : 15})
    ${positionFilter(position)}
    OPTIONAL { ?team rdfs:label ?teamL FILTER(lang(?teamL)="ar") }
    ${LABELS} } ORDER BY DESC(?links) LIMIT 40`, 28000);
  return leaderboard(toHits(rows), 9);
}

async function nationPlayers(nationQid: string, position?: PositionDef | null): Promise<EngineHit[]> {
  const rows = await sparql(`SELECT ?p ?en ?ar ?links WHERE {
    ?p wdt:P1532 wd:${nationQid} ; wdt:P106 wd:Q937857 ; wdt:P569 ?dob
    FILTER(YEAR(?dob) >= ${new Date().getUTCFullYear() - 37})
    ?p wikibase:sitelinks ?links . FILTER(?links > ${position ? 6 : 12})
    ${positionFilter(position)}
    ${LABELS} } ORDER BY DESC(?links) LIMIT 30`);
  return leaderboard(toHits(rows), 9);
}

/** How many of the best-read players the varied part of a list may come from (the first three always stay on top). */
const VARIED_POOL = 15;

/**
 * Orders a league or nation list by what people look up now (Wikipedia reads over 60 days) instead of by the number
 * of languages alone, then keeps the first three and varies the rest. Only an improvement, never a requirement: if
 * the numbers cannot be had in time, the list keeps the order it came in.
 */
async function leaderboard(hits: EngineHit[], n: number): Promise<EngineHit[]> {
  const ids = hits.flatMap((hit) => (hit.qid ? [hit.qid] : []));
  const ranked = rankByViews(hits, await viewsByQid(ids));
  return ranked ? shuffleTop(ranked, n, VARIED_POOL) : shuffleTop(hits, n);
}

interface Entity extends Candidate {
  clubQid: string | null;
  clubAr: string | null;
  wikiAr: string | null;
  wikiEn: string | null;
}

const isArabic = (text: string) => /[؀-ۿ]/.test(text);
const isQid = (value: unknown): value is string => typeof value === "string" && /^Q\d+$/.test(value);

/** At most this many items per name go to the (single) enrichment query. */
const MAX_CANDIDATES = 14;

/** Wikipedia's own "did you mean" for a misspelt name (e.g. "Mbape" → "Mbappé"). */
async function spellingSuggestion(text: string): Promise<string | null> {
  const lang = isArabic(text) ? "ar" : "en";
  const data = await getJson(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srinfo=suggestion&srlimit=1&format=json&srsearch=${encodeURIComponent(text)}`,
    6000,
  );
  const suggestion = data?.query?.searchinfo?.suggestion;
  return typeof suggestion === "string" && suggestion.trim() && suggestion.trim() !== text.trim() ? suggestion.trim() : null;
}

/** Which items each free search returned: its place in that search and the label or alias it matched. */
type Found = Map<string, { ranks: Partial<Record<Channel, number>>; matched: string[] }>;

function note(found: Found, channel: Channel, id: string, rank: number, matched?: string | null) {
  const entry = found.get(id) ?? { ranks: {}, matched: [] };
  const before = entry.ranks[channel];
  if (before === undefined || rank < before) entry.ranks[channel] = rank;
  if (matched && !entry.matched.includes(matched)) entry.matched.push(matched);
  found.set(id, entry);
}

function attach(found: Found, entity: Entity) {
  const seen = found.get(entity.qid);
  entity.ranks = seen?.ranks;
  entity.matched = seen?.matched;
}

/** Search 1 — Wikidata labels and aliases (start of a name; says which label or alias matched). */
async function labelSearch(text: string): Promise<{ id: string; matched: string | null }[]> {
  const lang = isArabic(text) ? "ar" : "en";
  const search = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=10&language=${lang}&uselang=${lang}&search=${encodeURIComponent(text)}`,
    9000,
  );
  return ((search?.search ?? []) as { id?: unknown; match?: { text?: unknown } }[]).flatMap((hit) =>
    isQid(hit.id) ? [{ id: hit.id, matched: typeof hit.match?.text === "string" ? hit.match.text : null }] : [],
  );
}

/** Search 2 — Wikidata full text, footballers only: finds a word INSIDE a name ("Ronaldo" in "Cristiano Ronaldo"). */
async function fulltextPlayers(text: string): Promise<string[]> {
  const terms = plainTerms(text);
  if (!terms) return [];
  const data = await getJson(
    `https://www.wikidata.org/w/api.php?action=query&list=search&srnamespace=0&srlimit=8&srprop=&format=json&formatversion=2&srsearch=${encodeURIComponent(`${terms} haswbstatement:P106=Q937857`)}`,
    7000,
  );
  return ((data?.query?.search ?? []) as { title?: unknown }[]).map((hit) => hit.title).filter(isQid);
}

/** Search 3 — Wikipedia's own search: names inside sentences, other spellings, "salah liverpool". */
async function wikipediaIds(text: string): Promise<string[]> {
  const terms = plainTerms(text);
  if (!terms) return [];
  const arabic = isArabic(text);
  const term = arabic ? `${terms} "كرة قدم"` : `${terms} footballer`;
  const data = await getJson(
    `https://${arabic ? "ar" : "en"}.wikipedia.org/w/api.php?action=query&generator=search&gsrnamespace=0&gsrlimit=8&prop=pageprops&ppprop=wikibase_item&format=json&formatversion=2&gsrsearch=${encodeURIComponent(term)}`,
    7000,
  );
  const raw: unknown = data?.query?.pages;
  const pages = (Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : []) as {
    index?: number;
    pageprops?: { wikibase_item?: unknown };
  }[];
  return [...pages]
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((page) => page.pageprops?.wikibase_item)
    .filter(isQid);
}

async function toEntities(found: Found, ids: string[], text: string): Promise<Entity[]> {
  const entities = await entitiesByIds(ids, text);
  for (const entity of entities) attach(found, entity);
  return entities;
}

/**
 * Footballers, clubs and national teams matching a free-text name. `deep` adds the full-text search
 * (curated home-screen names do not need it).
 */
async function lookupEntities(text: string, deep = true, found: Found = new Map()): Promise<Entity[]> {
  const [labels, fulltext] = await Promise.allSettled([
    labelSearch(text),
    deep ? fulltextPlayers(text) : Promise.resolve([] as string[]),
  ]);
  if (labels.status === "fulfilled") labels.value.forEach((hit, rank) => note(found, "label", hit.id, rank, hit.matched));
  if (fulltext.status === "fulfilled") fulltext.value.forEach((id, rank) => note(found, "fulltext", id, rank));
  // Nothing at all because the service failed (not because nothing matched): the caller must see the failure.
  if (found.size === 0 && labels.status === "rejected") throw labels.reason;
  return toEntities(found, closestFirst(found).slice(0, MAX_CANDIDATES), text);
}

/** Ids ordered by their best place in any search (first of each list first), so the cap never cuts one search's top results. */
function closestFirst(found: Found): string[] {
  const best = (ranks: Partial<Record<Channel, number>>) =>
    Math.min(99, ...Object.values(ranks).filter((rank): rank is number => typeof rank === "number"));
  return [...found.entries()]
    .map(([id, entry], index) => ({ id, rank: best(entry.ranks), index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.id);
}

async function entitiesByIds(ids: string[], text: string): Promise<Entity[]> {
  if (!ids.length) return [];
  const rows = await sparql(`SELECT ?p ?en ?ar ?kind ?club ?clubAr ?clubEn ?since ?links ?arT ?enT ?dob ?dod WHERE {
    VALUES ?p { ${ids.map((i) => `wd:${i}`).join(" ")} }
    { ?p wdt:P106 wd:Q937857 . BIND("player" AS ?kind)
      OPTIONAL { ?p wdt:P569 ?dob } OPTIONAL { ?p wdt:P570 ?dod }
      OPTIONAL { ?p p:P54 ?st . ?st ps:P54 ?club . FILTER NOT EXISTS { ?st pq:P582 ?e }
        ?club wdt:P31/wdt:P279* wd:Q476028 .
        OPTIONAL { ?st pq:P580 ?since }
        OPTIONAL { ?club rdfs:label ?clubAr FILTER(lang(?clubAr)="ar") }
        OPTIONAL { ?club rdfs:label ?clubEn FILTER(lang(?clubEn)="en") } } }
    UNION { ?p wdt:P31/wdt:P279* wd:Q6979593 . BIND("national" AS ?kind) }
    UNION { ?p wdt:P31/wdt:P279* wd:Q476028 . BIND("club" AS ?kind) }
    OPTIONAL { ?p wikibase:sitelinks ?links }
    OPTIONAL { ?arW schema:about ?p ; schema:isPartOf <https://ar.wikipedia.org/> ; schema:name ?arT }
    OPTIONAL { ?enW schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enT }
    ${LABELS} }`);
  const qidOf = (r: Record<string, string>) => r["p"]?.split("/").pop() ?? "";
  const entities: Entity[] = [];
  for (const id of ids) {
    const mine = rows.filter((r) => qidOf(r) === id);
    const first = mine[0];
    if (!first) continue;
    // A player with several open stints: the most recently started one is the current club.
    const clubRow = mine.filter((r) => r["club"]).sort((a, b) => (b["since"] ?? "").localeCompare(a["since"] ?? ""))[0];
    const born = Number.parseInt((mine.map((r) => r["dob"]).find(Boolean) ?? "").slice(0, 4), 10);
    entities.push({
      qid: id,
      kind: first["kind"] as Entity["kind"],
      en: cleanLabel(first["en"] ?? text),
      ar: first["ar"] ? cleanLabel(first["ar"]) : null,
      clubQid: clubRow?.["club"]?.split("/").pop() ?? null,
      clubAr: clubRow?.["clubAr"] ?? null,
      clubEn: clubRow?.["clubEn"] ?? null,
      links: Number(first["links"] ?? 0) || 0,
      wikiAr: first["arT"] ?? null,
      wikiEn: first["enT"] ?? null,
      birthYear: Number.isFinite(born) ? born : null,
      deceased: mine.some((r) => Boolean(r["dod"])),
    });
  }
  return entities;
}

/** Wikipedia reads of the closest candidates (one request): the tie-breaker between namesakes. */
async function addViews(entities: Entity[]) {
  const titled = entities.filter((entity) => entity.wikiEn);
  if (titled.length === 0) return;
  const views = await pageviewsFor(titled.map((entity) => entity.wikiEn as string)).catch(() => null);
  if (!views) return;
  for (const entity of titled) {
    const seen = views.get(articleKey(entity.wikiEn as string));
    if (seen) entity.views = seen.total;
  }
}

/**
 * One full round for one spelling: label search + full-text search, then Wikipedia's search when no
 * candidate explains every typed word, then Wikipedia reads when the first two are a close race. Each
 * extra step is optional: if it fails, the answer still comes from the ones that worked.
 * `deep: false` is the light round (a single label search) used for spelling guesses.
 */
async function search(text: string, deep = true): Promise<Ranked<Entity>[]> {
  const found: Found = new Map();
  let entities = await lookupEntities(text, deep, found);
  let ranked = rankCandidates(text, entities);
  if (deep && nameTokens(text).length >= 2 && Math.max(0, ...ranked.map((r) => r.cover)) < 0.95) {
    const ids = await wikipediaIds(text).catch(() => [] as string[]);
    ids.forEach((id, rank) => note(found, "wikipedia", id, rank));
    const known = new Set(entities.map((entity) => entity.qid));
    const fresh = ids.filter((id) => !known.has(id));
    if (fresh.length) entities = [...entities, ...(await toEntities(found, fresh, text).catch(() => []))];
    for (const entity of entities) attach(found, entity);
    ranked = rankCandidates(text, entities);
  }
  if (deep && ranked.length > 1 && !isClearWinner(ranked)) {
    await addViews(ranked.slice(0, 12).map((r) => r.item));
    ranked = rankCandidates(text, entities);
  }
  const usable = ranked.filter((r) => r.admissible);
  return usable.length ? usable : ranked;
}

/** Resolve a name, most probable first; if nothing matches, retry with the spelling Wikipedia suggests. */
async function resolveEntities(text: string): Promise<{ ranked: Ranked<Entity>[]; corrected: string | null }> {
  const direct = await search(text);
  if (direct.length) return { ranked: direct, corrected: null };
  const suggestion = await spellingSuggestion(text).catch(() => null);
  if (suggestion) {
    const ranked = await search(suggestion).catch(() => []);
    if (ranked.length) return { ranked, corrected: suggestion };
  }
  // No "did you mean" from Wikipedia: try the usual spelling slips (hamza, ى/ي, doubled letters…).
  for (const variant of spellingVariants(text)) {
    const ranked = await search(variant, false).catch(() => []);
    if (ranked.length) return { ranked, corrected: variant };
  }
  return { ranked: [], corrected: null };
}

/** Classify and answer a query from open data. Returns null when nothing matched. */
export async function engineSearch(query: string): Promise<EngineResult | null> {
  const key = normAr(query);
  // A slow or busy open-data service must not empty the results: reuse the last good answer.
  const lastGood = () => cacheGet<EngineResult>(`engine-last:${key}`);
  const result = await answer(query).catch(() => null);
  if (result?.hits.length) {
    cacheSet(`engine-last:${key}`, result, 7 * 86400000);
    return result;
  }
  return lastGood() ?? result;
}

/** Players of a position taken from the built-in pack: instant and independent of open data. */
function packPlayers(position: PositionDef): EngineHit[] {
  return shuffled(
    ROSTER.filter((p) => {
      const pos = normAr(packFor(p.latinName)?.position ?? "");
      return position.packWords.some((word) => pos.includes(word));
    }),
  )
    .slice(0, 8)
    .map((p) => ({ ...p, club: null }));
}

/** Run a position-filtered search; if it finds nothing, say so and show the unfiltered answer instead. */
async function withPosition(
  position: PositionDef | null,
  scope: string,
  run: (position: PositionDef | null) => Promise<EngineHit[]>,
  fallbackText: string,
): Promise<EngineResult | null> {
  if (position) {
    const filtered = await run(position).catch(() => []);
    if (filtered.length) return { hits: filtered, interpretation: `عرضنا ${position.label} من ${scope}.` };
  }
  const hits = await run(null);
  if (!hits.length) return null;
  return { hits, interpretation: position ? `لم نجد ${position.label} مؤكدين في ${scope}، فعرضنا ${fallbackText}.` : `عرضنا ${fallbackText}.` };
}

async function answer(query: string): Promise<EngineResult | null> {
  const intent = classifyQuery(query);
  return cached<EngineResult | null>(`engine:v2:${normAr(query)}`, 6 * 60 * 60 * 1000, async () => {
    if (intent.kind === "position") {
      const hits = packPlayers(intent.position);
      return hits.length ? { hits, interpretation: `عرضنا نجومًا من ${intent.position.label}.` } : null;
    }
    if (intent.kind === "league") {
      const { league, position } = intent;
      return withPosition(position, league.label, (pos) => leaguePlayers(league.qid, pos), `نجومًا من ${league.label}`);
    }
    if (intent.kind === "nation") {
      const { nation, position } = intent;
      return withPosition(position, nation.label, (pos) => nationPlayers(nation.qid, pos), `لاعبين من ${nation.label}`);
    }
    const { ranked, corrected } = await resolveEntities(intent.text);
    const entity = ranked[0]?.item;
    if (!entity) return null;
    const fixed = corrected ? ` (صحّحنا الكتابة إلى «${corrected}»)` : "";
    if (entity.kind === "club") {
      const name = entity.ar ?? entity.en;
      const result = await withPosition(intent.position, name, (pos) => squadOf(entity.qid, 9, pos), `لاعبي ${name} الحاليين`);
      return result && fixed ? { ...result, interpretation: result.interpretation + fixed } : result;
    }
    if (entity.kind === "national") {
      const nat = await sparql(`SELECT ?c WHERE { wd:${entity.qid} wdt:P1532|wdt:P17 ?c } LIMIT 1`).catch(() => []);
      const country = nat[0]?.["c"]?.split("/").pop();
      const name = entity.ar ?? entity.en;
      if (!country) return null;
      const result = await withPosition(intent.position, name, (pos) => nationPlayers(country, pos), `لاعبين من ${name}`);
      return result && fixed ? { ...result, interpretation: result.interpretation + fixed } : result;
    }
    const toHit = (e: Entity): EngineHit => ({
      latinName: e.en,
      displayName: e.ar ?? e.en,
      club: e.clubAr,
      qid: e.qid,
      ...(e.wikiAr ? { wikiAr: e.wikiAr } : {}),
      ...(e.wikiEn ? { wikiEn: e.wikiEn } : {}),
    });
    const player = toHit(entity);
    // Common names ("رونالدو", "صلاح") match several footballers: show the notable ones too.
    const namesakes = notableNamesakes(ranked, 3).map((r) => toHit(r.item));
    const mates = entity.clubQid ? await squadOf(entity.clubQid, 8).catch(() => []) : [];
    const known = new Set([player, ...namesakes].map((h) => h.latinName.toLowerCase()));
    const others = mates.filter((m) => !known.has(m.latinName.toLowerCase()));
    const hits = [player, ...namesakes, ...others].slice(0, 8);
    if (hits.length > 1) {
      // The first bubble is the most probable person; say so when several people answer to the name.
      const interpretation = namesakes.length
        ? `عرضنا اللاعبين المطابقين لاسم «${intent.text}»${others.length ? " ومعهم زملاء من النادي نفسه" : ""}. الأرجح أنك تقصد «${player.displayName}».`
        : `عرضنا ${player.displayName} ومعه لاعبون من ${entity.clubAr ?? "ناديه"}.`;
      return { hits, interpretation: interpretation + fixed };
    }
    // No squad data: keep the field alive with other well-known names (no clubs invented).
    const stars = shuffled(ROSTER.filter((p) => p.latinName.toLowerCase() !== player.latinName.toLowerCase()))
      .slice(0, 5)
      .map((p) => ({ ...p, club: null }));
    return { hits: [player, ...stars], interpretation: `عرضنا ${player.displayName} ومعه نجوم آخرون للاكتشاف.${fixed}` };
  });
}

export interface HomeIdentity {
  qid: string;
  wikiAr: string | null;
  wikiEn: string | null;
  club: string | null;
}

/** Resolve the exact cited Wikipedia page, never the most famous namesake. */
export async function resolveCitedPlayer(title: string, language: "ar" | "en"): Promise<EngineHit | null> {
  const data = await getJson(`https://${language}.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(title)}`);
  const qid: unknown = data.query?.pages?.[0]?.pageprops?.wikibase_item;
  if (typeof qid !== "string" || !/^Q\d+$/.test(qid)) return null;
  const person = (await entitiesByIds([qid], title)).find(e => e.kind === "player");
  if (!person) return null;
  return {
    latinName: person.en, displayName: person.ar ?? person.en, club: person.clubAr, qid,
    ...(person.wikiAr ? { wikiAr: person.wikiAr } : {}),
    ...(person.wikiEn ? { wikiEn: person.wikiEn } : {}),
  };
}

/**
 * Pin a home-screen name to ONE Wikidata person (the most notable one, so "Pelé" is the legend),
 * with his own Wikipedia pages and, if still open, his current club (a coach's team for coaches).
 */
export async function resolveHomePerson(latinName: string, role: "player" | "keeper" | "coach"): Promise<HomeIdentity | null> {
  return cached(`home-id:${role}:${latinName}`, 7 * 86400000, async () => {
    if (role !== "coach") {
      // A curated name: the label search alone is enough (no full-text search, no extra requests).
      const best = pickPrimary((await lookupEntities(latinName, false)).filter((e) => e.kind === "player"));
      return best ? { qid: best.qid, wikiAr: best.wikiAr, wikiEn: best.wikiEn, club: best.clubAr } : null;
    }
    const search = await getJson(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=6&language=en&search=${encodeURIComponent(latinName)}`,
      9000,
    );
    const ids: string[] = (search.search ?? []).map((s: { id: string }) => s.id).filter((id: string) => /^Q\d+$/.test(id));
    if (!ids.length) return null;
    const rows = await sparql(`SELECT ?p ?links ?arT ?enT ?clubAr WHERE {
      VALUES ?p { ${ids.map((i) => `wd:${i}`).join(" ")} }
      ?p wdt:P106 wd:Q628099 .
      OPTIONAL { ?p wikibase:sitelinks ?links }
      OPTIONAL { ?arW schema:about ?p ; schema:isPartOf <https://ar.wikipedia.org/> ; schema:name ?arT }
      OPTIONAL { ?enW schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enT }
      OPTIONAL { ?club p:P286 ?st . ?st ps:P286 ?p . FILTER NOT EXISTS { ?st pq:P582 ?e }
        ?club wdt:P31/wdt:P279* wd:Q476028 .
        ?club rdfs:label ?clubAr FILTER(lang(?clubAr)="ar") } }`);
    const top = [...rows].sort((a, b) => Number(b["links"] ?? 0) - Number(a["links"] ?? 0))[0];
    if (!top) return null;
    const topQid = top["p"]?.split("/").pop() ?? "";
    const mine = rows.filter((r) => r["p"]?.split("/").pop() === topQid);
    return { qid: topQid, wikiAr: top["arT"] ?? null, wikiEn: top["enT"] ?? null, club: mine.find((r) => r["clubAr"])?.["clubAr"] ?? null };
  });
}

/** A coach's current team (Arabic name) from Wikidata, or null. */
export async function coachClubOf(qid: string): Promise<string | null> {
  if (!/^Q\d+$/.test(qid)) return null;
  return cached(`coach-club:${qid}`, 86400000, async () => {
    const rows = await sparql(`SELECT ?clubAr WHERE {
      ?club p:P286 ?st . ?st ps:P286 wd:${qid} . FILTER NOT EXISTS { ?st pq:P582 ?e }
      ?club wdt:P31/wdt:P279* wd:Q476028 .
      ?club rdfs:label ?clubAr FILTER(lang(?clubAr)="ar") } LIMIT 3`);
    return rows[0]?.["clubAr"] ?? "";
  }).then((v) => v || null);
}
