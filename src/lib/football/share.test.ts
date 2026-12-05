import { describe, expect, test } from "bun:test";
import { buildShareUrl, parseShareParams, seedFromShare } from "./share";

describe("share links", () => {
  test("round trip keeps name, Arabic name and qid", () => {
    const url = new URL(buildShareUrl({ latinName: "Lionel Messi", displayName: "ميسي", qid: "Q615" }, "https://x.app"));
    const parsed = parseShareParams(Object.fromEntries(url.searchParams));
    expect(parsed).toEqual({ p: "Lionel Messi", n: "ميسي", q: "Q615" });
    expect(seedFromShare(parsed)?.qid).toBe("Q615");
  });
  test("rejects junk", () => {
    expect(parseShareParams({})).toEqual({});
    expect(parseShareParams({ p: "A", q: "<script>" })).toEqual({ p: "A" });
    expect(seedFromShare({})).toBeNull();
  });
});
