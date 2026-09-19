import {
  CURRENCY_CODES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  type CurrencyCode,
  type PropertyStatus,
  type PropertyType,
} from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number];
}

export interface CloudinaryAsset {
  publicId: string;
  secureUrl: string;
  version: number;
  format: string;
  width: number;
  height: number;
  bytes: number;
}

export interface Property extends AuditTimestamps {
  ownerUserId: Types.ObjectId;
  title: string;
  description: string;
  rentAmountMinor: number;
  currency: CurrencyCode;
  address: string;
  location: GeoPoint;
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  media: CloudinaryAsset[];
  status: PropertyStatus;
  termsAcceptedAt: Date | null;
  reviewedByUserId: Types.ObjectId | null;
  reviewedAt: Date | null;
  reviewReason: string | null;
  flaggedAt: Date | null;
  flaggedByUserId: Types.ObjectId | null;
  archivedAt: Date | null;
  bookingRevision: number;
  availabilityRevision: number;
  viewingSlotRevision: number;
  viewingSlotsRequired: boolean;
  availableFrom: Date | null;
  availabilityTimezone: string | null;
  publicationPausedAt: Date | null;
}

const geoPointSchema = new Schema<GeoPoint>(
  {
    type: { type: String, required: true, enum: ["Point"], default: "Point" },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coordinates: number[]) =>
          coordinates.length === 2 &&
          Number.isFinite(coordinates[0]) &&
          Number.isFinite(coordinates[1]) &&
          coordinates[0]! >= -180 &&
          coordinates[0]! <= 180 &&
          coordinates[1]! >= -90 &&
          coordinates[1]! <= 90,
        message: "Coordinates must be [longitude, latitude].",
      },
    },
  },
  { _id: false, versionKey: false },
);

const cloudinaryAssetSchema = new Schema<CloudinaryAsset>(
  {
    publicId: { type: String, required: true, trim: true, maxlength: 500 },
    secureUrl: { type: String, required: true, trim: true, maxlength: 1000 },
    version: { type: Number, required: true, min: 1 },
    format: { type: String, required: true, trim: true, maxlength: 20 },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    bytes: { type: Number, required: true, min: 1 },
  },
  { _id: false, versionKey: false },
);

const propertySchema = new Schema<Property>(
  {
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 160 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 5000 },
    rentAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
    currency: { type: String, required: true, enum: CURRENCY_CODES, default: "BDT" },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    location: { type: geoPointSchema, required: true },
    type: { type: String, required: true, enum: PROPERTY_TYPES },
    bedrooms: { type: Number, required: true, min: 0, max: 100, validate: Number.isInteger },
    bathrooms: { type: Number, required: true, min: 0, max: 100 },
    amenities: {
      type: [String],
      default: [],
      validate: {
        validator: (amenities: string[]) => amenities.length <= 100,
        message: "A property cannot contain more than 100 amenities.",
      },
    },
    media: { type: [cloudinaryAssetSchema], default: [] },
    status: { type: String, required: true, enum: PROPERTY_STATUSES, default: "DRAFT" },
    termsAcceptedAt: { type: Date, default: null },
    reviewedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewReason: { type: String, trim: true, maxlength: 500, default: null },
    flaggedAt: { type: Date, default: null },
    flaggedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    archivedAt: { type: Date, default: null },
    bookingRevision: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0, select: false },
    availabilityRevision: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0 },
    viewingSlotRevision: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0 },
    viewingSlotsRequired: { type: Boolean, required: true, default: false },
    availableFrom: { type: Date, default: null },
    availabilityTimezone: { type: String, trim: true, maxlength: 100, default: null },
    publicationPausedAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

propertySchema.pre("validate", function () {
  if (this.status !== "DRAFT" && !this.termsAcceptedAt) {
    this.invalidate("termsAcceptedAt", "Submitted properties require accepted commission and contact terms.");
  }

  if (["ACTIVE", "FLAGGED", "DEAL_CONFIRMED"].includes(this.status) && (!this.reviewedAt || !this.reviewedByUserId)) {
    this.invalidate("reviewedAt", "A reviewed property state requires reviewer metadata.");
  }

  if (this.status === "FLAGGED" && (!this.flaggedAt || !this.flaggedByUserId || !this.reviewReason)) {
    this.invalidate("flaggedAt", "A fraud-flagged property requires flag metadata and a reason.");
  }

  if (this.status === "ARCHIVED" && !this.archivedAt) {
    this.invalidate("archivedAt", "An archived property requires an archive timestamp.");
  }
});

propertySchema.index({ location: "2dsphere" }, { name: "geo_properties_location" });
propertySchema.index({ ownerUserId: 1, status: 1, updatedAt: -1 }, { name: "idx_properties_owner_status_updated" });
propertySchema.index({ status: 1, updatedAt: 1, _id: 1 }, { name: "idx_properties_moderation_queue" });
propertySchema.index({ status: 1, flaggedAt: 1, _id: 1 }, { name: "idx_properties_flagged_queue" });
propertySchema.index(
  { status: 1, rentAmountMinor: 1, type: 1, bedrooms: 1, bathrooms: 1 },
  { name: "idx_properties_public_search" },
);

export const PropertyModel = getOrCreateModel("Property", propertySchema);
