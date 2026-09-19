import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NominatimProvider } from "../../src/providers/geocoding.provider.js";

describe("NominatimProvider", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("identifies the application, bounds Bangladesh results, and parses valid coordinates", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            display_name: "Dhaka, Bangladesh",
            lat: "23.7643863",
            lon: "90.3890144",
            boundingbox: ["23.60", "23.92", "90.22", "90.54"],
          },
        ]),
        { status: 200 },
      ),
    );

    await expect(new NominatimProvider().searchAddress("Dhaka")).resolves.toEqual([
      {
        displayName: "Dhaka, Bangladesh",
        latitude: 23.7643863,
        longitude: 90.3890144,
        boundingBox: [23.6, 23.92, 90.22, 90.54],
      },
    ]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("q=Dhaka");
    expect(url).toContain("countrycodes=bd");
    expect(url).toContain("limit=5");
    expect(init.headers).toMatchObject({
      "User-Agent": expect.stringContaining("PropertyRentalPlatform/1.0 (+http://localhost:3000)"),
      Referer: "http://localhost:3000",
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns an empty result set without inventing an address", async () => {
    fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
    await expect(new NominatimProvider().searchAddress("No matching place")).resolves.toEqual([]);
  });

  it.each([
    ["quota response", new Response("limited", { status: 429 })],
    ["malformed payload", new Response(JSON.stringify({ invalid: true }), { status: 200 })],
    [
      "invalid coordinate",
      new Response(JSON.stringify([{ display_name: "Bad", lat: "999", lon: "90" }]), { status: 200 }),
    ],
  ])("rejects a %s", async (_label, response) => {
    fetchMock.mockResolvedValue(response);
    await expect(new NominatimProvider().searchAddress("Dhaka")).rejects.toThrow();
  });

  it("propagates a bounded-request timeout", async () => {
    fetchMock.mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
    await expect(new NominatimProvider().searchAddress("Dhaka")).rejects.toMatchObject({ name: "TimeoutError" });
  });
});
