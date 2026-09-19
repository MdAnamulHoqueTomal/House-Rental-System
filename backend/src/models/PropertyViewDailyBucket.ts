import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

/**
 * A privacy-minimal daily counter of eligible public property-detail views.
 * Never stores a raw IP address, session fingerprint, or user identifier —
 * only an atomically incremented count per Property per Asia/Dhaka calendar day.
 */
export interface PropertyViewDailyBucket extends AuditTimestamps {
  propertyId: Types.ObjectId;
  /** Asia/Dhaka local calendar day, formatted YYYY-MM-DD. */
  dateKey: string;
  viewCount: number;
}

const propertyViewDailyBucketSchema = new Schema<PropertyViewDailyBucket>(
  {
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: "Property" },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    viewCount: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
  },
  auditedSchemaOptions,
);

propertyViewDailyBucketSchema.index(
  { propertyId: 1, dateKey: 1 },
  { name: "uq_property_view_buckets_property_date", unique: true },
);
propertyViewDailyBucketSchema.index({ dateKey: 1, propertyId: 1 }, { name: "idx_property_view_buckets_date_property" });

export const PropertyViewDailyBucketModel = getOrCreateModel("PropertyViewDailyBucket", propertyViewDailyBucketSchema);
