import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

/** Durable counter used to enforce an owner's non-archived listing limit atomically. */
export interface OwnerPropertyQuota extends AuditTimestamps {
  ownerUserId: Types.ObjectId;
  activePropertyCount: number;
}

const ownerPropertyQuotaSchema = new Schema<OwnerPropertyQuota>(
  {
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    activePropertyCount: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0 },
  },
  auditedSchemaOptions,
);

ownerPropertyQuotaSchema.index({ ownerUserId: 1 }, { name: "uq_owner_property_quota_owner", unique: true });

export const OwnerPropertyQuotaModel = getOrCreateModel("OwnerPropertyQuota", ownerPropertyQuotaSchema);
