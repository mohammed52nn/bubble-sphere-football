/** Self-sufficient search engine: Wikidata + fixed keyword tables. No AI credits needed. */
import { cacheGet, cacheSet, cached } from "./cache.server";
import { classifyQuery, cleanLabel, normAr, pickPrimary, shuffled, spellingVariants, type PositionDef } from "./query-classify";
import { packFor } from "./player-pack";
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
  return shuffleTop(toHits(rows), 9);
}

async function nationPlayers(nationQid: string, position?: PositionDef | null): Promise<EngineHit[]> {
  const rows = await sparql(`SELECT ?p ?en ?ar ?links WHERE {
    ?p wdt:P1532 wd:${nationQid} ; wdt:P106 wd:Q937857 ; wdt:P569 ?dob
    FILTER(YEAR(?dob) >= ${new Date().getUTCFullYear() - 37})
    ?p wikibase:sitelinks ?links . FILTER(?links > ${position ? 6 : 12})
    ${positionFilter(position)}
    ${LABELS} } ORDER BY DESC(?links) LIMIT 30`);
  return shuffleTop(toHits(rows), 9);
}

/** Keep the most notable first, vary the rest so repeated searches feel alive. */
function shuffleTop(hits: EngineHit[], n: number): EngineHit[] {
  const head = hits.slice(0, 3);
  return [...head, ...shuffled(hits.slice(3))].slice(0, n);
}

interface Entity {
  qid: string;
  kind: "player" | "club" | "national";
  en: string;
  ar: string | null;
  clubQid: string | null;
  clubAr: string | null;
  links: number;
  wikiAr: string | null;
  wikiEn: string | null;
}

const isArabic = (text: string) => /[؀-ۿ]/.test(text);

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

/** Footballers, clubs and national teams matching a free-text name, in search-relevance order. */
async function lookupEntities(text: string): Promise<Entity[]> {
  const lang = isArabic(text) ? "ar" : "en";
  const search = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=8&language=${lang}&uselang=${lang}&search=${encodeURIComponent(text)}`,
    9000,
  );
  const ids: string[] = (search.search ?? []).map((s: { id: string }) => s.id).filter((id: string) => /^Q\d+$/.test(id));
  return entitiesByIds(ids, text);
}

async function entitiesByIds(ids: string[], text: string): Promise<Entity[]> {
  if (!ids.length) return [];
  const rows = await sparql(`SELECT ?p ?en ?ar ?kind ?club ?clubAr ?since ?links ?arT ?enT WHERE {
    VALUES ?p { ${ids.map((i) => `wd:${i}`).join(" ")} }
    { ?p wdt:P106 wd:Q937857 . BIND("player" AS ?kind)
      OPTIONAL { ?p p:P54 ?st . ?st ps:P54 ?club . FILTER NOT EXISTS { ?st pq:P582 ?e }
        ?club wdt:P31/wdt:P279* wd:Q476028 .
        OPTIONAL { ?st pq:P580 ?since }
        OPTIONAL { ?club rdfs:label ?clubAr FILTER(lang(?clubAr)="ar") } } }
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
    entities.push({
      qid: id,
      kind: first["kind"] as Entity["kind"],
      en: cleanLabel(first["en"] ?? text),
      ar: first["ar"] ? cleanLabel(first["ar"]) : null,
      clubQid: clubRow?.["club"]?.split("/").pop() ?? null,
      clubAr: clubRow?.["clubAr"] ?? null,
      links: Number(first["links"] ?? 0) || 0,
      wikiAr: first["arT"] ?? null,
      wikiEn: first["enT"] ?? null,
    });
  }
  return entities;
}

/** Resolve a name; if nothing matches, retry once with the spelling Wikipedia suggests. */
async function resolveEntities(text: string): Promise<{ entities: Entity[]; corrected: string | null }> {
  const direct = await lookupEntities(text);
  if (direct.length) return { entities: direct, corrected: null };
  const suggestion = await spellingSuggestion(text).catch(() => null);
  if (suggestion) {
    const entities = await lookupEntities(suggestion).catch(() => []);
    if (entities.length) return { entities, corrected: suggestion };
  }
  // No "did you mean" from Wikipedia: try the usual spelling slips (hamza, ى/ي, doubled letters…).
  for (const variant of spellingVariants(text)) {
    const entities = await lookupEntities(variant).catch(() => []);
    if (entities.length) return { entities, corrected: variant };
  }
  return { entities: [], corrected: null };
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
  return cached<EngineResult | null>(`engine:${normAr(query)}`, 6 * 60 * 60 * 1000, async () => {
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
    const { entities, corrected } = await resolveEntities(intent.text);
    const entity = pickPrimary(entities);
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
    const namesakes = entities
      .filter((e) => e !== entity && e.kind === "player" && e.links >= 10)
      .sort((a, b) => b.links - a.links)
      .slice(0, 2)
      .map(toHit);
    const mates = entity.clubQid ? await squadOf(entity.clubQid, 8).catch(() => []) : [];
    const known = new Set([player, ...namesakes].map((h) => h.latinName.toLowerCase()));
    const others = mates.filter((m) => !known.has(m.latinName.toLowerCase()));
    const hits = [player, ...namesakes, ...others].slice(0, 8);
    if (hits.length > 1) {
      const interpretation = namesakes.length
        ? `عرضنا اللاعبين المطابقين لاسم «${intent.text}»${others.length ? " ومعهم زملاء من النادي نفسه" : ""}.`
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
      const best = pickPrimary((await lookupEntities(latinName)).filter((e) => e.kind === "player"));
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
