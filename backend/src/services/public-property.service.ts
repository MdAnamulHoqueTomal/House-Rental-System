import { Types } from "mongoose";

import type { AuthenticatedUser } from "../types/express.js";
import { listActiveReservationPropertyIds } from "../repositories/deal.repository.js";
import { recordEligiblePropertyView } from "../repositories/property-view.repository.js";
import {
  findPublicPropertiesInBounds,
  findPublicPropertyMarkersInBounds,
  findPublicPropertyById,
  type PublicPropertyFilters,
} from "../repositories/property.repository.js";
import { listPublicPropertyViewingSlots } from "../repositories/viewing-slot.repository.js";
import { dhakaDateKeyFor } from "../utils/analytics-range.js";
import { isEligiblePropertyViewRequest } from "../utils/crawler-detection.js";
import { HttpError } from "../utils/http-error.js";

export interface PublicPropertyViewContext {
  actor: AuthenticatedUser | undefined;
  userAgent: string | undefined;
  purposeHeaders: Array<string | undefined>;
}

export const PUBLIC_PROPERTY_MARKER_CAP = 500;

/** Lists active properties and emits a deterministic opaque cursor for the next page. */
export async function searchPublicProperties(filters: Omit<PublicPropertyFilters, "cursor"> & { cursor?: string }) {
  const cursor = filters.cursor ? decodeCursor(filters.cursor) : undefined;
  const { cursor: _cursor, ...queryFilters } = filters;
  const [rows, markerRows] = await Promise.all([
    findPublicPropertiesInBounds({ ...queryFilters, ...(cursor ? { cursor } : {}) }),
    cursor ? Promise.resolve([]) : findPublicPropertyMarkersInBounds(queryFilters, PUBLIC_PROPERTY_MARKER_CAP),
  ]);
  const limit = filters.limit ?? 24;
  const page = rows.slice(0, limit);
  const tail = page.at(-1);
  const reservedPropertyIds = await listActiveReservationPropertyIds(page.map((property) => property._id));
  return {
    properties: page.map((property) => ({
      ...property,
      availability: reservedPropertyIds.has(String(property._id)) ? ("RESERVED" as const) : ("AVAILABLE" as const),
    })),
    nextCursor: rows.length > limit && tail ? encodeCursor(tail.updatedAt, tail._id) : null,
    markers: markerRows.slice(0, PUBLIC_PROPERTY_MARKER_CAP),
    markerMeta: { cap: PUBLIC_PROPERTY_MARKER_CAP, truncated: markerRows.length > PUBLIC_PROPERTY_MARKER_CAP },
  };
}

/** Returns one active listing for anonymous discovery without exposing private listing states. */
export async function getPublicProperty(propertyId: string, viewContext: PublicPropertyViewContext) {
  if (!Types.ObjectId.isValid(propertyId)) {
    throw new HttpError(404, "NOT_FOUND", "Property not found.");
  }
  const property = await findPublicPropertyById(new Types.ObjectId(propertyId));
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  const [reservedPropertyIds, viewingSlots] = await Promise.all([
    listActiveReservationPropertyIds([property._id]),
    listPublicPropertyViewingSlots(property._id, new Date()),
  ]);

  if (isEligiblePropertyView(property.ownerUserId, viewContext)) {
    try {
      await recordEligiblePropertyView(property._id, dhakaDateKeyFor(new Date()));
    } catch {
      // Best-effort analytics counter; it must never fail the property-detail response.
    }
  }

  return {
    ...property,
    availability: reservedPropertyIds.has(String(property._id)) ? ("RESERVED" as const) : ("AVAILABLE" as const),
    viewingSlots,
  };
}

/**
 * A view is eligible when it plausibly represents a Client (anonymous or authenticated) looking
 * at a listing they do not own or moderate — excludes the listing Owner, staff/Super Admin,
 * and known crawler/prefetch traffic. Non-200 responses are inherently excluded because this
 * runs only after the Property has already been found.
 */
function isEligiblePropertyView(ownerUserId: Types.ObjectId, viewContext: PublicPropertyViewContext): boolean {
  if (!isEligiblePropertyViewRequest(viewContext.userAgent, viewContext.purposeHeaders)) return false;
  const { actor } = viewContext;
  if (!actor) return true;
  if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") return false;
  if (actor.id === String(ownerUserId)) return false;
  return true;
}

function encodeCursor(updatedAt: Date, id: Types.ObjectId) {
  return Buffer.from(JSON.stringify({ updatedAt: updatedAt.toISOString(), id: id.toString() })).toString("base64url");
}
function decodeCursor(value: string) {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { updatedAt?: string; id?: string };
    const updatedAt = new Date(decoded.updatedAt ?? "");
    if (!decoded.id || !Types.ObjectId.isValid(decoded.id) || Number.isNaN(updatedAt.getTime())) throw new Error();
    return { updatedAt, id: new Types.ObjectId(decoded.id) };
  } catch {
    throw new HttpError(400, "INVALID_CURSOR", "Pagination cursor is invalid.");
  }
}
