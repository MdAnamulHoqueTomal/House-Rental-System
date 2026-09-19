import type {
  OwnerViewingSlotDto,
  OwnerViewingSlotUpdateDto,
  PropertyDraftDto,
  PropertyType,
  PublicViewingSlotDto,
  ViewingSlotInputDto,
} from "@rental/contracts";

import { apiRequest } from "./api-client";

export interface PublicProperty {
  id: string;
  title: string;
  description: string;
  rentAmountMinor: number;
  currency: "BDT";
  address: string;
  location: { type: "Point"; coordinates: [number, number] };
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  media: { secureUrl: string; width: number; height: number }[];
  availability: "AVAILABLE" | "RESERVED" | "RENTED" | "UNAVAILABLE";
  updatedAt: string;
  viewingSlots: PublicViewingSlotDto[];
}
export type PublicPropertyMarker = Pick<PublicProperty, "id" | "title" | "address" | "location">;
export interface PropertySearchFilters {
  west: number;
  south: number;
  east: number;
  north: number;
  limit?: number;
  minRentAmountMinor?: number;
  maxRentAmountMinor?: number;
  type?: string;
  bedrooms?: number;
  bathrooms?: number;
  cursor?: string;
}
export interface OwnerProperty extends Omit<PublicProperty, "media" | "availability" | "viewingSlots"> {
  availability: "AVAILABLE" | "RESERVED" | "RENTED" | "UNAVAILABLE" | "SCHEDULED" | "READY_TO_RELIST";
  ownerUserId: string;
  status: "DRAFT" | "PENDING_REVIEW" | "ACTIVE" | "FLAGGED" | "ARCHIVED" | "DEAL_CONFIRMED";
  reviewReason: string | null;
  termsAcceptedAt: string | null;
  reviewedAt: string | null;
  archivedAt: string | null;
  availableFrom?: string | null;
  availabilityTimezone?: string | null;
  availabilityRevision?: number;
  viewingSlotRevision: number;
  viewingSlots: OwnerViewingSlotDto[];
  createdAt: string;
  media: {
    publicId: string;
    secureUrl: string;
    version: number;
    format: string;
    width: number;
    height: number;
    bytes: number;
  }[];
}
export interface PropertyReviewQueueItem extends OwnerProperty {
  owner: { id: string; name: string; email: string };
}
export interface FlaggedPropertyQueueItem extends PropertyReviewQueueItem {
  flagContext: {
    reason: string;
    flaggedAt: string;
    flaggedBy: { id: string; name: string; email: string };
  };
}
export type PropertyDraftInput = PropertyDraftDto;

/** Fetches the next safe public-property search page. */
export function searchProperties(filters: PropertySearchFilters, signal: AbortSignal | null = null) {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined) parameters.set(key, String(value));
  return apiRequest<{
    properties: PublicProperty[];
    nextCursor: string | null;
    markers: PublicPropertyMarker[];
    markerMeta: { cap: number; truncated: boolean };
  }>(`/properties?${parameters.toString()}`, { signal });
}

/** Fetches one active listing for a public property-detail view. */
export const getPublicProperty = (id: string, signal: AbortSignal | null = null) =>
  apiRequest<{ property: PublicProperty }>(`/properties/${id}`, { signal });

/** Owner property portfolio and lifecycle transports. */
export const getMyProperties = (signal: AbortSignal | null = null) =>
  apiRequest<{ properties: OwnerProperty[] }>("/properties/mine", { signal });
export const createProperty = (input: PropertyDraftInput) =>
  apiRequest<{ property: OwnerProperty }>("/properties", { method: "POST", body: JSON.stringify(input) });
export const updateProperty = (id: string, input: PropertyDraftInput) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}`, { method: "PATCH", body: JSON.stringify(input) });
export const submitProperty = (id: string) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}/submit`, {
    method: "POST",
    body: JSON.stringify({ termsAccepted: true }),
  });
export const archiveProperty = (id: string) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}/archive`, { method: "POST" });
export const restoreProperty = (id: string) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}/restore`, { method: "POST" });
export const schedulePropertyAvailability = (
  id: string,
  input: { availableFrom: string; timezone: string; expectedAvailabilityRevision: number },
) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}/availability-schedule`, {
    method: "POST",
    body: JSON.stringify(input),
  });
export const relistProperty = (id: string, expectedAvailabilityRevision: number) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${id}/relist`, {
    method: "POST",
    body: JSON.stringify({ expectedAvailabilityRevision }),
  });

export const createViewingSlot = (
  propertyId: string,
  input: ViewingSlotInputDto & { expectedScheduleRevision: number },
) =>
  apiRequest<{ slot: OwnerViewingSlotDto; scheduleRevision: number }>(`/properties/${propertyId}/viewing-slots`, {
    method: "POST",
    body: JSON.stringify(input),
  });

export const updateViewingSlot = (propertyId: string, slotId: string, input: OwnerViewingSlotUpdateDto) =>
  apiRequest<{ slot: OwnerViewingSlotDto; scheduleRevision: number }>(
    `/properties/${propertyId}/viewing-slots/${slotId}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );

export const closeViewingSlot = (
  propertyId: string,
  slotId: string,
  input: { expectedSlotRevision: number; expectedScheduleRevision: number },
) =>
  apiRequest<{ slot: OwnerViewingSlotDto; scheduleRevision: number }>(
    `/properties/${propertyId}/viewing-slots/${slotId}/close`,
    { method: "POST", body: JSON.stringify(input) },
  );

/** Authorized listing-moderation transports. */
export const getPropertyReviewQueue = (signal: AbortSignal | null = null) =>
  apiRequest<{ properties: PropertyReviewQueueItem[] }>("/properties/review-queue", { signal });
export const reviewProperty = (input: { propertyId: string; action: "APPROVE" | "REJECT"; reason?: string }) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${input.propertyId}/review`, {
    method: "POST",
    body: JSON.stringify({ action: input.action, ...(input.reason ? { reason: input.reason } : {}) }),
  });
export const getPropertyFraudInventory = (signal: AbortSignal | null = null) =>
  apiRequest<{ properties: PropertyReviewQueueItem[] }>("/properties/fraud-inventory", { signal });
export const getFlaggedPropertyQueue = (page = 1, limit = 25, signal: AbortSignal | null = null) =>
  apiRequest<{
    properties: FlaggedPropertyQueueItem[];
    pagination: { page: number; limit: number; total: number };
  }>(`/properties/flagged-queue?page=${page}&limit=${limit}`, { signal });
export const flagProperty = (input: { propertyId: string; reason: string }) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${encodeURIComponent(input.propertyId)}/flag`, {
    method: "POST",
    body: JSON.stringify({ reason: input.reason }),
  });
export const resolveFlaggedProperty = (input: { propertyId: string; action: "RESTORE" | "ARCHIVE"; reason: string }) =>
  apiRequest<{ property: OwnerProperty }>(`/properties/${encodeURIComponent(input.propertyId)}/flagged-resolution`, {
    method: "POST",
    body: JSON.stringify({ action: input.action, reason: input.reason }),
  });

export interface UploadSignature {
  apiKey: string;
  cloudName: string;
  folder: string;
  publicId: string;
  timestamp: number;
  signature: string;
  expiresAt: string;
  uploadUrl: string;
  allowedFormats: string[];
  maxBytes: number;
  signedParameters: { allowedFormats: string };
}
export const createUploadSignature = (signal: AbortSignal | null = null) =>
  apiRequest<{ upload: UploadSignature }>("/uploads/signature", {
    method: "POST",
    body: JSON.stringify({ filename: "property-image" }),
    signal,
  });
export const verifyUpload = (publicId: string, version: number, signal: AbortSignal | null = null) =>
  apiRequest<{
    asset: {
      publicId: string;
      version: number;
      secureUrl: string;
      format: string;
      width: number;
      height: number;
      bytes: number;
    };
  }>("/uploads/verify", { method: "POST", body: JSON.stringify({ publicId, version }), signal });
