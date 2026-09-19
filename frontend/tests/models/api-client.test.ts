import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError, apiRequest, requestRetryDelay, shouldRetryRequest } from "../../src/models/api/api-client";
import { accessTokenStore } from "../../src/models/auth/access-token.store";

describe("api client resilience", () => {
  afterEach(() => {
    accessTokenStore.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not attach JSON content type to a bodyless GET", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest<{ ok: boolean }>("/health")).resolves.toEqual({ ok: true });
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.has("content-type")).toBe(false);
  });

  it("preserves authoritative API errors and does not retry validation failures", async () => {
    const envelope = {
      error: {
        code: "VALIDATION_FAILED",
        details: [{ field: "title", message: "Property title is required." }],
        message: "Validation failed.",
        requestId: "request-1",
      },
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(envelope), { status: 400 })));

    const error = await apiRequest("/properties").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ error: envelope.error, status: 400 });
    expect(shouldRetryRequest(0, error)).toBe(false);
  });

  it("maps network failures to a retryable stable client error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const error = await apiRequest("/properties").catch((caught: unknown) => caught);
    expect(error).toMatchObject({ error: { code: "NETWORK_UNAVAILABLE" }, status: 0 });
    expect(shouldRetryRequest(0, error)).toBe(true);
    expect(shouldRetryRequest(2, error)).toBe(false);
  });

  it("bounds stalled requests and reports a timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), {
              once: true,
            });
          }),
      ),
    );

    await expect(apiRequest("/slow", { timeoutMs: 5 })).rejects.toMatchObject({
      error: { code: "REQUEST_TIMEOUT" },
      status: 408,
    });
  });

  it("uses a bounded Retry-After delay", () => {
    const error = new ApiRequestError(
      { error: { code: "RATE_LIMIT_EXCEEDED", details: [], message: "Wait.", requestId: "request-2" } },
      429,
      60_000,
    );
    expect(requestRetryDelay(0, error)).toBe(30_000);
  });

  it("never retries an intentional query cancellation", () => {
    const error = new ApiRequestError(
      { error: { code: "REQUEST_CANCELLED", details: [], message: "Cancelled.", requestId: "client" } },
      0,
    );
    expect(shouldRetryRequest(0, error)).toBe(false);
  });
});
