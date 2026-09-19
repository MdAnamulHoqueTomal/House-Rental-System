import type { CurrencyCode, PropertyStatus, PropertyType } from "@rental/contracts";
import type { Types } from "mongoose";

import { PropertyModel, type CloudinaryAsset, type GeoPoint } from "../models/Property.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreatePropertyInput {
  ownerUserId: Types.ObjectId;
  title: string;
  description: string;
  rentAmountMinor: number;
  currency?: CurrencyCode;
  address: string;
  location: GeoPoint;
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  amenities?: string[];
  media?: CloudinaryAsset[];
  status?: PropertyStatus;
  termsAcceptedAt?: Date | null;
  viewingSlotsRequired?: boolean;
}

export interface PublicGeoBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface PublicPropertyFilters {
  bounds: PublicGeoBounds;
  minRentAmountMinor?: number;
  maxRentAmountMinor?: number;
  type?: PropertyType;
  bedrooms?: number;
  bathrooms?: number;
  limit?: number;
  cursor?: { updatedAt: Date; id: Types.ObjectId };
}

export async function createProperty(input: CreatePropertyInput, options: RepositoryWriteOptions = {}) {
  const property = new PropertyModel(input);
  await property.save(sessionOption(options));
  return property;
}

export function findOwnedPropertyById(propertyId: Types.ObjectId, ownerUserId: Types.ObjectId) {
  return PropertyModel.findOne({ _id: propertyId, ownerUserId }).lean().exec();
}

export function listOwnedProperties(ownerUserId: Types.ObjectId, limit = 50) {
  return PropertyModel.find({ ownerUserId })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(limit)
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Returns the oldest submitted listings first for bounded staff moderation. */
export function listPendingPropertyReviewQueue(limit = 50) {
  return PropertyModel.find({ status: "PENDING_REVIEW" })
    .sort({ updatedAt: 1, _id: 1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Returns active public listings for bounded, permission-scoped fraud moderation. */
export function listActivePropertyModerationInventory(limit = 50) {
  return PropertyModel.find({ status: "ACTIVE" })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Returns one bounded page of fraud-flagged listings oldest-first for final disposition. */
export function listFlaggedPropertyModerationQueue(page = 1, limit = 25) {
  const boundedLimit = Math.min(Math.max(limit, 1), 50);
  const boundedPage = Math.max(page, 1);
  return PropertyModel.find({ status: "FLAGGED", flaggedAt: { $ne: null } })
    .sort({ flaggedAt: 1, _id: 1 })
    .skip((boundedPage - 1) * boundedLimit)
    .limit(boundedLimit)
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Counts fraud flags awaiting final disposition for pagination metadata. */
export function countFlaggedProperties() {
  return PropertyModel.countDocuments({ status: "FLAGGED", flaggedAt: { $ne: null } })
    .maxTimeMS(5_000)
    .exec();
}

/** Counts non-archived listings for the owner to enforce the platform anti-spam limit. */
export function countNonArchivedPropertiesForOwner(ownerUserId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyModel.countDocuments({ ownerUserId, status: { $ne: "ARCHIVED" } }, sessionOption(options)).exec();
}

export function countPropertiesForOwner(ownerUserId: Types.ObjectId, status?: PropertyStatus) {
  return PropertyModel.countDocuments({ ownerUserId, ...(status ? { status } : {}) }).exec();
}

export function countPropertiesByStatus(status: PropertyStatus) {
  return PropertyModel.countDocuments({ status }).exec();
}

/** Returns a property regardless of public visibility for authorized moderation. */
export function findPropertyById(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyModel.findById(propertyId, null, sessionOption(options)).lean().exec();
}

/** Serializes availability-sensitive visit and Deal transactions on one active property. */
export function lockActivePropertyForBooking(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "ACTIVE" },
    { $inc: { bookingRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .select("+bookingRevision")
    .exec();
}

/** Atomically removes a newly reserved property from anonymous discovery. */
export function pausePropertyForReservation(
  propertyId: Types.ObjectId,
  expectedBookingRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "ACTIVE", bookingRevision: expectedBookingRevision, publicationPausedAt: null },
    { $set: { publicationPausedAt: new Date() } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Marks a reserved property permanently confirmed once its Deal's rent payment is verified. */
export function confirmPropertyDeal(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "ACTIVE", publicationPausedAt: { $ne: null } },
    { $set: { status: "DEAL_CONFIRMED" } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Schedules owner-controlled reavailability with optimistic concurrency. */
export function scheduleOwnedPropertyAvailability(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  expectedAvailabilityRevision: number,
  availableFrom: Date,
  availabilityTimezone: string,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    {
      _id: propertyId,
      ownerUserId,
      status: "ACTIVE",
      publicationPausedAt: { $ne: null },
      availabilityRevision: expectedAvailabilityRevision,
    },
    { $set: { availableFrom, availabilityTimezone }, $inc: { availabilityRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Republishes only a paused, scheduled, unreserved, reviewed listing. */
export function relistOwnedProperty(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  expectedAvailabilityRevision: number,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    {
      _id: propertyId,
      ownerUserId,
      status: "ACTIVE",
      publicationPausedAt: { $ne: null },
      availableFrom: { $lte: now },
      availabilityRevision: expectedAvailabilityRevision,
    },
    { $set: { publicationPausedAt: null }, $inc: { availabilityRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Applies an owner-scoped lifecycle or editable-field update. */
export function updateOwnedProperty(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  update: Record<string, unknown>,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, ownerUserId },
    { $set: update },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Serializes Owner viewing-slot mutations for one eligible property. */
export function advanceOwnedPropertyViewingSlotRevision(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  expectedRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    {
      _id: propertyId,
      ownerUserId,
      status: { $in: ["DRAFT", "ACTIVE"] },
      publicationPausedAt: null,
      viewingSlotRevision: expectedRevision,
    },
    { $set: { viewingSlotsRequired: true }, $inc: { viewingSlotRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Archives an owned listing only when its current state permits the transition. */
export function archiveOwnedProperty(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, ownerUserId, status: { $nin: ["ARCHIVED", "FLAGGED", "DEAL_CONFIRMED"] } },
    { $set: { status: "ARCHIVED", archivedAt: new Date() } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Restores an archived owned listing to a private, editable draft. */
export function restoreArchivedOwnedProperty(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, ownerUserId, status: "ARCHIVED" },
    {
      $set: {
        status: "DRAFT",
        archivedAt: null,
        termsAcceptedAt: null,
        reviewReason: null,
        reviewedAt: null,
        reviewedByUserId: null,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Applies a staff moderation decision only while the listing is awaiting review. */
export function moderatePendingProperty(
  propertyId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  update: Record<string, unknown>,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "PENDING_REVIEW" },
    { $set: { ...update, reviewedAt: new Date(), reviewedByUserId: reviewerUserId } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Hides an active listing when an authorized fraud reviewer flags it. */
export function flagActiveProperty(
  propertyId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  reason: string,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "ACTIVE" },
    {
      $set: {
        status: "FLAGGED",
        reviewReason: reason,
        reviewedAt: new Date(),
        reviewedByUserId: reviewerUserId,
        flaggedAt: new Date(),
        flaggedByUserId: reviewerUserId,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Restores a flagged listing to public visibility after authorized moderation. */
export function restoreFlaggedProperty(
  propertyId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "FLAGGED", flaggedAt: { $ne: null } },
    {
      $set: {
        status: "ACTIVE",
        reviewReason: null,
        reviewedAt: new Date(),
        reviewedByUserId: reviewerUserId,
        flaggedAt: null,
        flaggedByUserId: null,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Archives a fraud-flagged listing without deleting property or financial history. */
export function archiveFlaggedProperty(
  propertyId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  return PropertyModel.findOneAndUpdate(
    { _id: propertyId, status: "FLAGGED", flaggedAt: { $ne: null } },
    {
      $set: {
        status: "ARCHIVED",
        archivedAt: new Date(),
        reviewedAt: new Date(),
        reviewedByUserId: reviewerUserId,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function findPublicPropertyById(propertyId: Types.ObjectId) {
  return PropertyModel.findOne({ _id: propertyId, status: "ACTIVE", publicationPausedAt: null })
    .maxTimeMS(3_000)
    .lean()
    .exec();
}

export function findPublicPropertiesInBounds(filters: PublicPropertyFilters) {
  const query = publicPropertyBoundsQuery(filters);
  if (filters.cursor)
    query.$or = [
      { updatedAt: { $lt: filters.cursor.updatedAt } },
      { updatedAt: filters.cursor.updatedAt, _id: { $lt: filters.cursor.id } },
    ];

  return PropertyModel.find(query)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(Math.min(filters.limit ?? 50, 100) + 1)
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Returns a lightweight map projection independent of card cursor pagination. */
export function findPublicPropertyMarkersInBounds(
  filters: Omit<PublicPropertyFilters, "cursor" | "limit">,
  cap: number,
) {
  return PropertyModel.find(publicPropertyBoundsQuery(filters))
    .select("_id title address location updatedAt")
    .sort({ updatedAt: -1, _id: -1 })
    .limit(Math.min(Math.max(cap, 1), 500) + 1)
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

function publicPropertyBoundsQuery(filters: Omit<PublicPropertyFilters, "cursor" | "limit">) {
  const query: Record<string, unknown> = {
    status: "ACTIVE",
    publicationPausedAt: null,
    location: {
      $geoWithin: {
        $geometry: {
          type: "Polygon",
          coordinates: [
            [
              [filters.bounds.west, filters.bounds.south],
              [filters.bounds.east, filters.bounds.south],
              [filters.bounds.east, filters.bounds.north],
              [filters.bounds.west, filters.bounds.north],
              [filters.bounds.west, filters.bounds.south],
            ],
          ],
        },
      },
    },
  };

  if (filters.minRentAmountMinor !== undefined || filters.maxRentAmountMinor !== undefined) {
    query.rentAmountMinor = {
      ...(filters.minRentAmountMinor !== undefined ? { $gte: filters.minRentAmountMinor } : {}),
      ...(filters.maxRentAmountMinor !== undefined ? { $lte: filters.maxRentAmountMinor } : {}),
    };
  }
  if (filters.type) query.type = filters.type;
  if (filters.bedrooms !== undefined) query.bedrooms = { $gte: filters.bedrooms };
  if (filters.bathrooms !== undefined) query.bathrooms = { $gte: filters.bathrooms };
  return query;
}
