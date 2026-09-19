import { presentOwnerViewingSlot, presentPublicViewingSlot, type ViewingSlotViewInput } from "./viewing-slot.view.js";

interface PropertyViewInput {
  _id: { toString(): string };
  ownerUserId: { toString(): string };
  title: string;
  description: string;
  rentAmountMinor: number;
  currency: string;
  address: string;
  location: unknown;
  type: string;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  media: unknown[];
  status: string;
  termsAcceptedAt: Date | null;
  reviewedAt: Date | null;
  reviewReason: string | null;
  flaggedAt?: Date | null;
  flaggedByUserId?: { toString(): string } | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  availability?: "AVAILABLE" | "RESERVED" | "RENTED" | "UNAVAILABLE" | "SCHEDULED" | "READY_TO_RELIST";
  availableFrom?: Date | null;
  availabilityTimezone?: string | null;
  availabilityRevision?: number;
  viewingSlotRevision?: number;
  viewingSlots?: ViewingSlotViewInput[];
}

/** Presents the flag event context only inside the Super Admin flagged queue. */
export function presentFlaggedPropertyQueueItem(
  property: PropertyViewInput,
  owner: PropertyOwnerViewInput,
  flaggedBy: PropertyOwnerViewInput,
) {
  return {
    ...presentPropertyReviewQueueItem(property, owner),
    flagContext: {
      reason: property.reviewReason,
      flaggedAt: property.flaggedAt,
      flaggedBy: {
        id: flaggedBy._id.toString(),
        name: flaggedBy.displayName,
        email: flaggedBy.email,
      },
    },
  };
}

/** Presents a safe property representation; ownership data is omitted for public clients. */
export function presentProperty(property: PropertyViewInput, includeOwner = false) {
  return {
    id: String(property._id),
    ...(includeOwner ? { ownerUserId: String(property.ownerUserId) } : {}),
    title: property.title,
    description: property.description,
    rentAmountMinor: property.rentAmountMinor,
    currency: property.currency,
    address: property.address,
    location: property.location,
    type: property.type,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    amenities: property.amenities,
    media: property.media,
    status: property.status,
    termsAcceptedAt: property.termsAcceptedAt,
    reviewedAt: property.reviewedAt,
    reviewReason: property.reviewReason,
    archivedAt: property.archivedAt,
    availableFrom: property.availableFrom ?? null,
    availabilityTimezone: property.availabilityTimezone ?? null,
    availabilityRevision: property.availabilityRevision ?? 0,
    viewingSlotRevision: property.viewingSlotRevision ?? 0,
    viewingSlots: (property.viewingSlots ?? []).map(includeOwner ? presentOwnerViewingSlot : presentPublicViewingSlot),
    availability:
      property.availability ??
      (property.status === "DEAL_CONFIRMED" ? "RENTED" : property.status === "ACTIVE" ? "AVAILABLE" : "UNAVAILABLE"),
    createdAt: property.createdAt,
    updatedAt: property.updatedAt,
  };
}

/** Presents an active listing for anonymous discovery without operational metadata. */
export function presentPublicProperty(property: PropertyViewInput) {
  return {
    id: String(property._id),
    title: property.title,
    description: property.description,
    rentAmountMinor: property.rentAmountMinor,
    currency: property.currency,
    address: property.address,
    location: property.location,
    type: property.type,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    amenities: property.amenities,
    media: property.media.map((asset) => {
      const safeAsset = asset as { secureUrl: string; width: number; height: number };
      return { secureUrl: safeAsset.secureUrl, width: safeAsset.width, height: safeAsset.height };
    }),
    availability: property.availability ?? "AVAILABLE",
    viewingSlots: (property.viewingSlots ?? []).map(presentPublicViewingSlot),
    updatedAt: property.updatedAt,
  };
}

/** Presents only the active-listing fields required for anonymous map discovery. */
export function presentPublicPropertyMarker(property: {
  _id: { toString(): string };
  title: string;
  address: string;
  location: unknown;
}) {
  return { id: String(property._id), title: property.title, address: property.address, location: property.location };
}

interface PropertyOwnerViewInput {
  _id: { toString(): string };
  displayName: string;
  email: string;
}

/** Presents a submitted listing and safe owner identity only to authorized reviewers. */
export function presentPropertyReviewQueueItem(property: PropertyViewInput, owner: PropertyOwnerViewInput) {
  return {
    ...presentProperty(property, true),
    owner: {
      id: owner._id.toString(),
      name: owner.displayName,
      email: owner.email,
    },
  };
}
