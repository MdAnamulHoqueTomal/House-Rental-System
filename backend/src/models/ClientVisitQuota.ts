import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

/** Durable UTC-month counter used to enforce the Client visit-request limit atomically. */
export interface ClientVisitQuota extends AuditTimestamps {
  clientUserId: Types.ObjectId;
  monthKey: string;
  requestCount: number;
}

const clientVisitQuotaSchema = new Schema<ClientVisitQuota>(
  {
    clientUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    monthKey: {
      type: String,
      required: true,
      immutable: true,
      validate: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    requestCount: { type: Number, required: true, min: 0, validate: Number.isInteger, default: 0 },
  },
  auditedSchemaOptions,
);

clientVisitQuotaSchema.index({ clientUserId: 1, monthKey: 1 }, { name: "uq_client_visit_quota_month", unique: true });

export const ClientVisitQuotaModel = getOrCreateModel("ClientVisitQuota", clientVisitQuotaSchema);
