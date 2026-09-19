import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface Session extends AuditTimestamps {
  userId: Types.ObjectId;
  tokenHash: string;
  /** Non-secret random input used with the server secret to reconstruct this session's credential. */
  tokenNonce: string | null;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: Types.ObjectId | null;
  ipHash: string;
  userAgentSummary: string;
}

const sessionSchema = new Schema<Session>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    tokenHash: { type: String, required: true, select: false },
    tokenNonce: { type: String, default: null, select: false, minlength: 64, maxlength: 64 },
    familyId: { type: String, required: true, trim: true, maxlength: 128 },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedBySessionId: { type: Schema.Types.ObjectId, ref: "Session", default: null },
    ipHash: { type: String, required: true, select: false },
    userAgentSummary: { type: String, required: true, maxlength: 300 },
  },
  auditedSchemaOptions,
);

sessionSchema.index({ tokenHash: 1 }, { name: "uq_sessions_token_hash", unique: true });
sessionSchema.index({ expiresAt: 1 }, { name: "ttl_sessions_expires_at", expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, familyId: 1 }, { name: "idx_sessions_user_family" });
sessionSchema.index({ familyId: 1, revokedAt: 1 }, { name: "idx_sessions_family_revoked" });

export const SessionModel = getOrCreateModel("Session", sessionSchema);
