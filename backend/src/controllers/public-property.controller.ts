import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import { getPublicProperty, searchPublicProperties } from "../services/public-property.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentPublicProperty, presentPublicPropertyMarker } from "../views/property.view.js";

/** Returns a cursor-paginated set of public active listings. */
export const search: RequestHandler = asyncHandler(async (request, response) => {
  const query = response.locals.validatedQuery as {
    west: number;
    south: number;
    east: number;
    north: number;
    minRentAmountMinor?: number;
    maxRentAmountMinor?: number;
    type?: never;
    bedrooms?: number;
    bathrooms?: number;
    limit: number;
    cursor?: string;
  };
  const result = await searchPublicProperties({
    bounds: { west: query.west, south: query.south, east: query.east, north: query.north },
    limit: query.limit,
    ...(query.minRentAmountMinor !== undefined ? { minRentAmountMinor: query.minRentAmountMinor } : {}),
    ...(query.maxRentAmountMinor !== undefined ? { maxRentAmountMinor: query.maxRentAmountMinor } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.bedrooms !== undefined ? { bedrooms: query.bedrooms } : {}),
    ...(query.bathrooms !== undefined ? { bathrooms: query.bathrooms } : {}),
    ...(query.cursor ? { cursor: query.cursor } : {}),
  } as never);
  response.json(
    successEnvelope({
      properties: result.properties.map(presentPublicProperty),
      nextCursor: result.nextCursor,
      markers: result.markers.map(presentPublicPropertyMarker),
      markerMeta: result.markerMeta,
    }),
  );
});

/** Returns one active listing for public discovery. */
export const detail: RequestHandler = asyncHandler(async (request, response) => {
  const property = await getPublicProperty(String(request.params.propertyId ?? ""), {
    actor: request.authenticatedUser,
    userAgent: request.headers["user-agent"],
    purposeHeaders: [headerValue(request.headers["purpose"]), headerValue(request.headers["sec-purpose"])],
  });
  response.json(successEnvelope({ property: presentPublicProperty(property) }));
});

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
