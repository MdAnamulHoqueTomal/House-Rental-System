import type { AddressCandidateDto } from "@rental/contracts";

import { createGeocodingProvider, GeocodingDisabledError } from "../providers/geocoding.provider.js";
import { HttpError } from "../utils/http-error.js";

const provider = createGeocodingProvider();

const RATE_LIMIT_MS = 1000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const cache = new Map<string, { candidates: AddressCandidateDto[]; expiresAt: number }>();
let lastRequestTime = 0;
let providerQueue: Promise<void> = Promise.resolve();

/** Returns bounded geocoding candidates while serializing and caching upstream requests. */
export async function searchAddress(query: string): Promise<AddressCandidateDto[]> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return [];
  }

  const cacheKey = normalizedQuery.toLocaleLowerCase("en-US");
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.candidates;
  }
  if (cached) cache.delete(cacheKey);

  try {
    const candidates = await enqueueProviderRequest(() => provider.searchAddress(normalizedQuery));
    cache.set(cacheKey, { candidates, expiresAt: Date.now() + CACHE_TTL_MS });
    if (cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value as string | undefined;
      if (oldestKey) cache.delete(oldestKey);
    }
    return candidates;
  } catch (error) {
    if (error instanceof GeocodingDisabledError) {
      throw new HttpError(503, "GEOCODING_DISABLED", "Address search is unavailable. Confirm the location manually.");
    }
    console.error(
      JSON.stringify({
        errorName: error instanceof Error ? error.name : "UnknownError",
        level: "error",
        message: "geocoding.provider_failed",
        timestamp: new Date().toISOString(),
      }),
    );
    throw new HttpError(502, "GEOCODING_PROVIDER_FAILED", "Failed to fetch address candidates from the provider.");
  }
}

async function enqueueProviderRequest<T>(request: () => Promise<T>): Promise<T> {
  const operation = providerQueue.then(async () => {
    const delay = Math.max(0, RATE_LIMIT_MS - (Date.now() - lastRequestTime));
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    lastRequestTime = Date.now();
    return request();
  });
  providerQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}
