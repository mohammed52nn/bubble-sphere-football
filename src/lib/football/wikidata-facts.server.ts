/** Licensed CC0 facts. Current club/number are selected from dated, non-deprecated senior-club statements. */
import { cached } from './cache.server';
import { wikiFetch } from './wiki-fetch.server';
import type { CareerStep, NationalTeamRecord } from './types';
export interface WikidataFacts {
  qid: string; birthDate: string | null; deathDate: string | null; nationality: string | null; position: string | null;
  height: string | null; club: string | null; foot: string | null; shirtNumber: string | null;
  career: CareerStep[]; achievements: string[];
  clubLogo: string | null; nationalTeam: NationalTeamRecord | null;
  /** Exact Wikipedia page titles of this person (never guessed from the name). */
  titles: { ar: string | null; en: string | null };
}
type Snak = { datavalue?: { value?: unknown } };
type Statement = { rank?: string; mainsnak?: Snak; qualifiers?: Record<string, Snak[]> };
type Entity = { labels?: Record<string, { value: string }>; claims?: Record<string, Statement[]>; sitelinks?: Record<string, { title?: string }> };
const value = (snak?: Snak) => snak?.datavalue?.value;
const id = (v: unknown): string | null => v && typeof v === 'object' && 'id' in v && typeof v.id === 'string' ? v.id : null;
const time = (v: unknown): string | null => v && typeof v === 'object' && 'time' in v && typeof v.time === 'string' ? v.time.replace(/^\+/, '').slice(0, 10) : null;
async function json(url: string): Promise<any> {
  const res = await wikiFetch(url);
  if (!res.ok) throw new Error(`wikidata_${res.status}`);
  return res.json();
}
const quantity = (v: unknown): number | null => {
  if (!v || typeof v !== 'object' || !('amount' in v)) return null;
  const n = Number((v as { amount: unknown }).amount);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const NATIONAL_CLASSES = ['Q6979593', 'Q1194951', 'Q1500'];
const JUNIOR_TEAM = /(\bU-?\d{2}\b|under|تحت|أقل من|أولمبي|olympic)/i;
const statements = (e: Entity, p: string) => (e.claims?.[p] ?? []).filter(s => s.rank !== 'deprecated');
/** `knownQid` is the exact person chosen by search: with it, no name lookup (and no mix-up with a namesake) happens. */
export async function wikidataFacts(latinName: string, refresh = false, knownQid?: string | null): Promise<WikidataFacts | null> {
  const exactQid = knownQid && /^Q\d+$/.test(knownQid) ? knownQid : null;
  return cached(`facts:v4:${exactQid ?? latinName}`, 86400000, async () => {
    let ids: string[];
    if (exactQid) ids = [exactQid];
    else {
      const search = await json(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=6&search=${encodeURIComponent(latinName)}`);
      ids = (search.search ?? []).map((s: { id: string }) => s.id).filter((s: string) => /^Q\d+$/.test(s));
    }
    if (!ids.length) return null;
    const data = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels|sitelinks&languages=ar|en&ids=${ids.join('|')}`);
    const qid = exactQid ?? ids.find(q => statements(data.entities[q], 'P106').some(s => id(value(s.mainsnak)) === 'Q937857'));
    if (!qid || !data.entities[qid]) return null;
    const e: Entity = data.entities[qid];
    const refs = new Set<string>();
    for (const claims of Object.values(e.claims ?? {})) for (const s of claims) { const ref = id(value(s.mainsnak)); if (ref) refs.add(ref); }
    const labels: Record<string, Entity> = {};
    const all = [...refs];
    for (let i = 0; i < all.length; i += 50) {
      const d = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|claims&languages=ar|en&ids=${all.slice(i, i + 50).join('|')}`);
      Object.assign(labels, d.entities);
    }
    const label = (ref: string | null) => ref ? labels[ref]?.labels?.['ar']?.value ?? labels[ref]?.labels?.['en']?.value ?? null : null;
    const pick = (p: string) => value(statements(e, p)[0]?.mainsnak);
    const allStints = statements(e, 'P54').map(s => ({
      team: id(value(s.mainsnak)), start: time(value(s.qualifiers?.['P580']?.[0])),
      end: time(value(s.qualifiers?.['P582']?.[0])), number: value(s.qualifiers?.['P1618']?.[0]),
      matches: quantity(value(s.qualifiers?.['P1350']?.[0])), goals: quantity(value(s.qualifiers?.['P1351']?.[0])),
    }));
    const isNational = (team: string) => statements(labels[team] ?? {}, 'P31').some(c => NATIONAL_CLASSES.includes(id(value(c.mainsnak)) ?? ''));
    const stints = allStints.filter(s => s.team && !isNational(s.team));
    const logoOf = (team: string | null | undefined): string | null => {
      const file = team ? value(statements(labels[team] ?? {}, 'P154')[0]?.mainsnak) : null;
      return typeof file === 'string' && file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=128` : null;
    };
    // Senior national team only (not under-21 / Olympic sides); the record with most matches wins.
    const seniorStints = allStints.filter(s => s.team && isNational(s.team) && !JUNIOR_TEAM.test(labels[s.team]?.labels?.['en']?.value ?? ''));
    const senior = [...seniorStints].sort((a, b) => (b.matches ?? -1) - (a.matches ?? -1))[0];
    const nationalName = senior?.team ? label(senior.team) : null;
    const nationalTeam: NationalTeamRecord | null = senior && nationalName && (senior.matches !== null || senior.goals !== null)
      ? { name: nationalName, matches: senior.matches, goals: senior.goals, period: `${senior.start?.slice(0, 4) ?? ''}–${senior.end?.slice(0, 4) ?? ''}` }
      : null;
    const today = new Date().toISOString().slice(0, 10);
    const current = stints.filter(s => s.start && s.start <= today && (!s.end || s.end > today)).sort((a,b) => (b.start ?? '').localeCompare(a.start ?? ''))[0];
    const h = pick('P2048');
    const amount = h && typeof h === 'object' && 'amount' in h ? Number(h.amount) : NaN;
    const unit = h && typeof h === 'object' && 'unit' in h ? String(h.unit) : '';
    const height = Number.isFinite(amount) ? `${Math.round(unit.endsWith('Q11573') ? amount * 100 : amount)} سم` : null;
    const career: CareerStep[] = stints.sort((a,b) => (a.start ?? '').localeCompare(b.start ?? '')).flatMap(s => {
      const club = label(s.team);
      return club ? [{ club, period: `${s.start?.slice(0,4) ?? ''}–${s.end?.slice(0,4) ?? ''}`, note: null, from: s.start, to: s.end, matches: s.matches, goals: s.goals, logo: logoOf(s.team) }] : [];
    });
    const lastStint = [...stints].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '')).pop();
    const clubLogo = logoOf(current?.team ?? lastStint?.team);
    const titles = { ar: e.sitelinks?.['arwiki']?.title ?? null, en: e.sitelinks?.['enwiki']?.title ?? null };
    return { qid, titles, birthDate: time(pick('P569')), deathDate: time(pick('P570')), nationality: label(id(pick('P1532'))) ?? label(id(pick('P27'))),
      position: label(id(pick('P413'))), height, club: label(current?.team ?? null), foot: label(id(pick('P8006'))),
      shirtNumber: typeof current?.number === 'string' ? current.number : null,
      career, clubLogo, nationalTeam, achievements: [...new Set(statements(e,'P166').map(s => label(id(value(s.mainsnak)))).filter((s): s is string => !!s))] };
  }, refresh);
}

/** Exact Wikipedia page titles for many people at once (one request per 50): lets every bubble get ITS OWN photo. */
export async function sitelinkTitles(qids: string[]): Promise<Record<string, { ar: string | null; en: string | null }>> {
  const wanted = [...new Set(qids.filter((q) => /^Q\d+$/.test(q)))];
  const out: Record<string, { ar: string | null; en: string | null }> = {};
  for (let i = 0; i < wanted.length; i += 50) {
    const batch = wanted.slice(i, i + 50);
    const data = await cached(`titles:${batch.join(',')}`, 7 * 86400000, async () =>
      json(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=arwiki|enwiki&ids=${batch.join('|')}`),
    ).catch(() => null);
    for (const q of batch) {
      const links = (data?.entities?.[q] as Entity | undefined)?.sitelinks;
      out[q] = { ar: links?.['arwiki']?.title ?? null, en: links?.['enwiki']?.title ?? null };
    }
  }
  return out;
}
