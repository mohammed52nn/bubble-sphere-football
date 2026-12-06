import { z } from "zod";
import { researchJson } from "./ai.server";
import { cached, cacheSet } from "./cache.server";
import { resolveCitedPlayer, resolveHomePerson, type EngineHit, type EngineResult } from "./search-engine.server";
import { wikiFetch } from "./wiki-fetch.server";
import { aiSearchSchema, RESEARCH_DOMAINS, safeResearchUrl, sourceContainsQuote } from "./tiered-research.server";

/** Fetch only explicitly trusted public sites; validate every redirect before following it. */
async function sourceText(value: string): Promise<string | null> {
  let url = safeResearchUrl(value);
  for (let i = 0; url && i < 4; i++) {
    const response = url.hostname.endsWith("wikipedia.org")
      ? await wikiFetch(url.toString(), { timeout: 10000, accept: "text/html", redirect: "manual" })
      : await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000) });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      url = next ? safeResearchUrl(new URL(next, url).toString()) : null;
      continue;
    }
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    const decoder = new TextDecoder();
    let text = ""; let bytes = 0;
    while (bytes < 1500000) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      text += decoder.decode(chunk.value, { stream: true });
    }
    await reader.cancel();
    return text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  }
  return null;
}

export async function aiFallbackSearch(query: string): Promise<EngineResult | null> {
  const raw = aiSearchSchema.parse(await researchJson({
    webSearch: true,
    system: `ابحث عبر Google عن المقصود بالسؤال، مع كل القيود المذكورة، لا أسماء مقاربة فقط. استخدم مصادر من ${RESEARCH_DOMAINS.join(", ")}. أعد حتى 3 لاعبين فقط، كل لاعب مع اقتباس حرفي قصير من صفحة المصدر يثبت سبب مطابقته للسؤال. لا تختلق اقتباسًا أو رابطًا. الشكل: {"players":[{"latinName":"Ronaldo","displayName":"رونالدو","reason":"هداف مونديال 2002","sourceUrl":"https://en.wikipedia.org/wiki/Ronaldo_(Brazilian_footballer)","quote":""}]}. إذا تعذر الإثبات أعد {"players":[]}.`,
    user: JSON.stringify({ query, date: new Date().toISOString().slice(0, 10) }),
  }));
  const checked = await Promise.all(raw.players.map(async candidate => {
    if (!safeResearchUrl(candidate.sourceUrl)) return null;
    const source = new URL(candidate.sourceUrl);
    const title = decodeURIComponent(source.pathname.replace(/^\/wiki\//, "")).replace(/_/g, " ");
    const isWiki = source.hostname === "en.wikipedia.org" || source.hostname === "ar.wikipedia.org";
    const identityPromise: Promise<EngineHit | null> = isWiki
      ? resolveCitedPlayer(title, source.hostname.startsWith("ar.") ? "ar" : "en")
      : resolveHomePerson(candidate.latinName, "player").then(person => person ? {
          latinName: candidate.latinName, displayName: candidate.displayName, club: person.club, qid: person.qid,
          ...(person.wikiAr ? { wikiAr: person.wikiAr } : {}), ...(person.wikiEn ? { wikiEn: person.wikiEn } : {}),
        } : null);
    const [identity, text] = await Promise.all([
      identityPromise.catch(() => null),
      sourceText(candidate.sourceUrl).catch(() => null),
    ]);
    if (!identity || !text || !sourceContainsQuote(text, candidate.quote)) return null;
    if (source.hostname.endsWith("wikipedia.org")) {
      if (title !== identity.wikiEn && title !== identity.wikiAr) return null;
    }
    // The cited page must name this person, not just contain an unrelated matching phrase.
    if (!sourceContainsQuote(text, candidate.latinName) && !sourceContainsQuote(text, candidate.displayName)) return null;
    return { candidate, identity };
  }));
  const valid = checked.filter(item => item !== null);
  if (!valid.length) return null;
  return {
    hits: valid.map(({ identity }) => identity),
    interpretation: valid.map(({ candidate }) => `${candidate.displayName}: ${candidate.reason}`).join(" — "),
    researchSources: valid.map(({ candidate }) => ({ label: new URL(candidate.sourceUrl).hostname, url: candidate.sourceUrl })),
  };
}

const summarySchema = z.object({ bio: z.string().trim().max(600) });

/** Only rewrite verified stable facts; never generate career, news or club claims. */
export async function aiProfileSummary(id: string, evidence: Record<string, unknown>): Promise<string | null> {
  return cached(`ai-bio:${id}`, 7 * 86400000, async () => {
    const raw = summarySchema.parse(await researchJson({
      system: 'اكتب نبذة عربية من جملتين، باستخدام الحقائق المرفقة فقط. لا تضف ناديًا حاليًا أو إنجازات أو آراء أو معلومات من الذاكرة. إذا كانت الحقائق غير كافية أعد {"bio":""} وإلا {"bio":"النبذة"}.',
      user: JSON.stringify(evidence),
    }));
    return raw.bio;
  }).then(text => text || null).catch(() => {
    // Avoid re-billing a biography that just failed or returned unusable output.
    cacheSet(`ai-bio:${id}`, "", 15 * 60000);
    return null;
  });
}