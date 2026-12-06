/** Polite shared access to Wikipedia/Wikidata: descriptive User-Agent, few parallel requests, short retry on rate limits. */
const UA = "FootballBubbles/1.0 (https://bubble-sphere-football.lovable.app; football discovery app)";
const MAX_PARALLEL = 4;
let active = 0;
const waiting: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await work();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function wikiFetch(url: string, init: { timeout?: number; accept?: string; redirect?: RequestRedirect } = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await slot(() =>
      fetch(url, {
        headers: { "User-Agent": UA, "Api-User-Agent": UA, Accept: init.accept ?? "application/json" },
        signal: AbortSignal.timeout(init.timeout ?? 9000),
        redirect: init.redirect ?? "follow",
      }),
    );
    if ((res.status !== 429 && res.status < 500) || attempt >= 2) return res;
    const after = Number(res.headers.get("retry-after"));
    await pause(Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 2500) : 600 * (attempt + 1));
  }
}
