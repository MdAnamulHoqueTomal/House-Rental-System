import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

/** A private identity document that Cloudinary has verified for one applicant. */
export interface VerificationUpload extends AuditTimestamps {
  applicantUserId: Types.ObjectId;
  publicId: string;
  version: number;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  verifiedAt: Date;
  /** Unconsumed uploads expire automatically; consumed uploads are retained with their case. */
  expiresAt: Date | null;
  consumedAt: Date | null;
  verificationCaseId: Types.ObjectId | null;
}

const verificationUploadSchema = new Schema<VerificationUpload>(
  {
    applicantUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    publicId: { type: String, required: true, trim: true, maxlength: 500, immutable: true, select: false },
    version: { type: Number, required: true, min: 1, immutable: true },
    mimeType: { type: String, required: true, trim: true, maxlength: 120, immutable: true },
    sizeBytes: { type: Number, required: true, min: 1, max: 10_000_000, immutable: true },
    checksumSha256: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true, select: false },
    verifiedAt: { type: Date, required: true, immutable: true },
    expiresAt: { type: Date, default: null },
    consumedAt: { type: Date, default: null },
    verificationCaseId: { type: Schema.Types.ObjectId, ref: "VerificationCase", default: null },
  },
  auditedSchemaOptions,
);

verificationUploadSchema.index(
  { applicantUserId: 1, publicId: 1, version: 1 },
  { name: "uq_verification_upload_applicant_asset", unique: true },
);
verificationUploadSchema.index(
  { applicantUserId: 1, consumedAt: 1, expiresAt: 1 },
  { name: "idx_verification_uploads_applicant_state" },
);
verificationUploadSchema.index({ expiresAt: 1 }, { name: "ttl_verification_uploads_expiry", expireAfterSeconds: 0 });

export const VerificationUploadModel = getOrCreateModel("VerificationUpload", verificationUploadSchema);
