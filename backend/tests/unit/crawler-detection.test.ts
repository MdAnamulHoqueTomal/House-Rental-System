import { describe, expect, it } from "vitest";

import { isEligiblePropertyViewRequest } from "../../src/utils/crawler-detection";

describe("isEligiblePropertyViewRequest", () => {
  it("accepts an ordinary browser User-Agent with no prefetch signal", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36";
    expect(isEligiblePropertyViewRequest(ua, [undefined, undefined])).toBe(true);
  });

  it("rejects a missing or empty User-Agent", () => {
    expect(isEligiblePropertyViewRequest(undefined, [undefined, undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest("", [undefined, undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest("   ", [undefined, undefined])).toBe(false);
  });

  it("rejects known search-engine and social-preview crawlers", () => {
    expect(isEligiblePropertyViewRequest("Mozilla/5.0 (compatible; Googlebot/2.1)", [undefined, undefined])).toBe(
      false,
    );
    expect(isEligiblePropertyViewRequest("facebookexternalhit/1.1", [undefined, undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest("Slackbot-LinkExpanding 1.0", [undefined, undefined])).toBe(false);
  });

  it("rejects common HTTP client libraries used for scripted/monitoring traffic", () => {
    expect(isEligiblePropertyViewRequest("curl/7.68.0", [undefined, undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest("python-requests/2.31.0", [undefined, undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest("PostmanRuntime/7.32.3", [undefined, undefined])).toBe(false);
  });

  it("rejects a browser speculative prefetch/prerender request", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36";
    expect(isEligiblePropertyViewRequest(ua, ["prefetch", undefined])).toBe(false);
    expect(isEligiblePropertyViewRequest(ua, [undefined, "prefetch;prerender"])).toBe(false);
  });
});
