import { Schema } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface RateLimitBucket extends AuditTimestamps {
  hashedKey: string;
  action: string;
  windowStart: Date;
  count: number;
  expiresAt: Date;
}

const rateLimitBucketSchema = new Schema<RateLimitBucket>(
  {
    hashedKey: { type: String, required: true, select: false },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    windowStart: { type: Date, required: true },
    count: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  auditedSchemaOptions,
);

rateLimitBucketSchema.index(
  { hashedKey: 1, action: 1, windowStart: 1 },
  { name: "uq_rate_limits_window", unique: true },
);
rateLimitBucketSchema.index({ expiresAt: 1 }, { name: "ttl_rate_limits_expires_at", expireAfterSeconds: 0 });

export const RateLimitBucketModel = getOrCreateModel("RateLimitBucket", rateLimitBucketSchema);
