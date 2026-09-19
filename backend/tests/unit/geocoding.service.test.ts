import { beforeEach, describe, expect, it, vi } from "vitest";

import { searchAddress } from "../../src/services/geocoding.service.js";
import { HttpError } from "../../src/utils/http-error.js";

// Mock the provider to avoid actual network calls
const providerSearch = vi.hoisted(() => vi.fn());

vi.mock("../../src/providers/geocoding.provider.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/providers/geocoding.provider.js")>();
  return {
    ...actual,
    createGeocodingProvider: vi.fn(() => ({
      searchAddress: providerSearch,
    })),
  };
});

describe("Geocoding Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    providerSearch.mockImplementation(async (query: string) => {
      if (query === "fail") throw new Error("Provider error");
      return [{ displayName: "Test Location, BD", latitude: 23.0, longitude: 90.0 }];
    });
  });

  it("should return empty array for empty query", async () => {
    const result = await searchAddress("   ");
    expect(result).toEqual([]);
  });

  it("should return candidates from provider", async () => {
    const result = await searchAddress("dhaka");
    expect(result).toHaveLength(1);
    expect(result[0]?.displayName).toBe("Test Location, BD");
  });

  it("caches normalized duplicate searches instead of repeating provider traffic", async () => {
    await expect(searchAddress("Unique Cache Query")).resolves.toHaveLength(1);
    await expect(searchAddress(" unique cache query ")).resolves.toHaveLength(1);
    expect(providerSearch).toHaveBeenCalledTimes(1);
  });

  it("should throw a safe HttpError on provider failure", async () => {
    const request = searchAddress("fail");
    await expect(request).rejects.toBeInstanceOf(HttpError);
    await expect(request).rejects.toThrowError("Failed to fetch address candidates from the provider.");
  });
});
