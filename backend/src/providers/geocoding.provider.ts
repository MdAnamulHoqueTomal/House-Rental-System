import { addressCandidateSchema, type AddressCandidateDto } from "@rental/contracts";
import { z } from "zod";

import { env } from "../config/env.js";

const nominatimResponseSchema = z.array(
  z
    .object({
      display_name: z.string(),
      lat: z.string(),
      lon: z.string(),
      boundingbox: z.array(z.string()).optional(),
    })
    .passthrough(),
);

export interface GeocodingProvider {
  searchAddress(query: string): Promise<AddressCandidateDto[]>;
}

/** Raised when assisted geocoding has been disabled through deployment configuration. */
export class GeocodingDisabledError extends Error {
  public constructor() {
    super("Assisted geocoding is disabled.");
    this.name = "GeocodingDisabledError";
  }
}

/** Nominatim adapter with a policy-compliant application identity and bounded response parsing. */
export class NominatimProvider implements GeocodingProvider {
  private readonly baseUrl = "https://nominatim.openstreetmap.org/search";
  private readonly userAgent = `PropertyRentalPlatform/1.0 (+${env.primaryFrontendOrigin})`;

  /** Searches Bangladesh addresses without exposing the upstream provider to browsers. */
  public async searchAddress(query: string): Promise<AddressCandidateDto[]> {
    const url = new URL(this.baseUrl);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "5");
    // Restrict search to Bangladesh per product requirements
    url.searchParams.set("countrycodes", "bd");

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": this.userAgent,
        Referer: env.primaryFrontendOrigin,
        Accept: "application/json",
        "Accept-Language": "en-US,en;q=0.9",
      },
      // Short timeout to avoid hanging the backend
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Nominatim provider failed with status ${response.status}`);
    }

    const data = await response.json();
    const parsed = nominatimResponseSchema.safeParse(data);

    if (!parsed.success) {
      throw new Error("Invalid response format from Nominatim provider");
    }

    const candidates = parsed.data.map((item) => {
      const candidate: AddressCandidateDto = {
        displayName: item.display_name,
        latitude: Number.parseFloat(item.lat),
        longitude: Number.parseFloat(item.lon),
      };

      if (item.boundingbox && item.boundingbox.length === 4) {
        candidate.boundingBox = [
          Number.parseFloat(item.boundingbox[0] as string),
          Number.parseFloat(item.boundingbox[1] as string),
          Number.parseFloat(item.boundingbox[2] as string),
          Number.parseFloat(item.boundingbox[3] as string),
        ];
      }

      return candidate;
    });

    const validated = addressCandidateSchema.array().safeParse(candidates);
    if (!validated.success) {
      throw new Error("Invalid coordinates returned by Nominatim provider");
    }
    return validated.data;
  }
}

class DisabledGeocodingProvider implements GeocodingProvider {
  public async searchAddress(): Promise<AddressCandidateDto[]> {
    throw new GeocodingDisabledError();
  }
}

/** Creates the configured geocoding adapter without initializing remote connections. */
export function createGeocodingProvider(): GeocodingProvider {
  switch (env.geocodingProvider) {
    case "nominatim":
      return new NominatimProvider();
    case "disabled":
      return new DisabledGeocodingProvider();
    default:
      throw new Error(`Unsupported geocoding provider: ${env.geocodingProvider as string}`);
  }
}
