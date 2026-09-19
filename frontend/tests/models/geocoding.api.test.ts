import { afterEach, describe, expect, it, vi } from "vitest";

import { searchAddress } from "../../src/models/api/geocoding.api";

describe("geocoding API", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the configured API root exactly once and forwards cancellation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { candidates: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await expect(searchAddress("Dhanmondi", controller.signal)).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/properties\/geocode\?address=Dhanmondi$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain("/api/v1/api/v1/");
  });
});
