import { afterEach, expect, mock, test } from "bun:test";

const sdk = await import("@lovable.dev/ai-gateway");
type Payload = Parameters<typeof sdk.streamChatCompletion>[0];
let payloads: Payload[] = [];
let failure: Error | null = null;
let release: (() => void) | null = null;
let hold: Promise<void> | null = null;

mock.module("@lovable.dev/ai-gateway", () => ({
  ...sdk,
  streamChatCompletion: async (payload: Payload) => {
    payloads.push(payload);
    if (failure) throw failure;
    return (async function* () {
      if (hold) await hold;
      yield { choices: [{ delta: { content: '{"players":' }, finish_reason: null }] };
      yield { choices: [{ delta: { content: '[]}' }, finish_reason: "stop" }] };
    })();
  },
}));

const { researchJson, aiAvailable, resetAiBreaker } = await import("./ai.server");
afterEach(() => {
  release?.(); release = null; hold = null; failure = null; payloads = [];
  resetAiBreaker();
});

test("deep search uses the selected model, web search and the existing 1200-token budget", async () => {
  expect(await researchJson({ system: "JSON", user: "question", webSearch: true })).toEqual({ players: [] });
  expect(payloads[0]?.model).toBe("google/gemini-3.8-flash");
  expect(payloads[0]?.max_tokens).toBe(1200);
  expect(payloads[0]?.tools).toEqual([{ type: "google_search" }]);
  expect(payloads.length).toBe(1);
});

test("profile summaries do not pay for a web search", async () => {
  await researchJson({ system: "JSON", user: "verified facts" });
  expect(payloads[0]?.tools).toBeUndefined();
  expect(payloads[0]?.response_format).toEqual({ type: "json_object" });
});

test("credit denial stops further calls rather than replaying generation", async () => {
  failure = new sdk.PaymentRequiredError("credits depleted", { httpStatus: 402 });
  await expect(researchJson({ system: "JSON", user: "question" })).rejects.toThrow("credits depleted");
  expect(aiAvailable()).toBe(false);
  await expect(researchJson({ system: "JSON", user: "question" })).rejects.toThrow("ai_paused");
  expect(payloads.length).toBe(1);
});

test("unknown generation outcome is not automatically sent again", async () => {
  failure = new sdk.NetworkError("unknown outcome", { outcome: "unknown" });
  await expect(researchJson({ system: "JSON", user: "question" })).rejects.toThrow("unknown outcome");
  await expect(researchJson({ system: "JSON", user: "question" })).rejects.toThrow("ai_paused");
  expect(payloads.length).toBe(1);
});

test("one worker permits at most 12 generations per hour", async () => {
  for (let i = 0; i < 12; i++) await researchJson({ system: "JSON", user: String(i) });
  await expect(researchJson({ system: "JSON", user: "13" })).rejects.toThrow("ai_paused");
  expect(payloads.length).toBe(12);
});

test("one worker permits only two concurrent generations", async () => {
  hold = new Promise<void>(resolve => { release = resolve; });
  const a = researchJson({ system: "JSON", user: "a" });
  const b = researchJson({ system: "JSON", user: "b" });
  await expect(researchJson({ system: "JSON", user: "c" })).rejects.toThrow("ai_paused");
  release?.();
  await Promise.all([a, b]);
  expect(payloads.length).toBe(2);
  expect(aiAvailable()).toBe(true);
});