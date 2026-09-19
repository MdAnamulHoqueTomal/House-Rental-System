import { VERIFICATION_STATUSES, type VerificationStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface VerificationCase extends AuditTimestamps {
  applicantUserId: Types.ObjectId;
  status: VerificationStatus;
  /** Server-owned verified-upload IDs. Client metadata is never stored here. */
  documentUploadIds: Types.ObjectId[];
  submittedAt: Date;
  /** The applicant's phone number at submission, for the reviewer to confirm. Null only on pre-phone legacy cases. */
  phoneNumber: string | null;
  reviewedAt: Date | null;
  reviewedByUserId: Types.ObjectId | null;
  rejectionReason: string | null;
}

const verificationCaseSchema = new Schema<VerificationCase>(
  {
    applicantUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    status: { type: String, required: true, enum: VERIFICATION_STATUSES, default: "PENDING" },
    documentUploadIds: {
      type: [Schema.Types.ObjectId],
      required: true,
      select: false,
      validate: {
        validator: (uploads: Types.ObjectId[]) => uploads.length > 0 && uploads.length <= 10,
        message: "A verification case requires between one and ten private documents.",
      },
    },
    submittedAt: { type: Date, required: true },
    phoneNumber: { type: String, trim: true, match: /^\+[1-9]\d{7,14}$/, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
  },
  auditedSchemaOptions,
);

verificationCaseSchema.pre("validate", function () {
  if (this.status === "PENDING" && (this.reviewedAt || this.reviewedByUserId || this.rejectionReason)) {
    this.invalidate("status", "A pending verification case cannot contain review metadata.");
  }

  if (this.status !== "PENDING" && (!this.reviewedAt || !this.reviewedByUserId)) {
    this.invalidate("reviewedAt", "A decided verification case requires reviewer metadata.");
  }

  if (this.status === "REJECTED" && !this.rejectionReason) {
    this.invalidate("rejectionReason", "A rejected verification case requires a reason.");
  }

  if (this.status === "APPROVED" && this.rejectionReason) {
    this.invalidate("rejectionReason", "An approved verification case cannot contain a rejection reason.");
  }
});

verificationCaseSchema.index(
  { applicantUserId: 1, status: 1 },
  {
    name: "uq_verification_pending_applicant",
    unique: true,
    partialFilterExpression: { status: "PENDING" },
  },
);
verificationCaseSchema.index({ applicantUserId: 1, createdAt: -1 }, { name: "idx_verification_applicant_created" });
verificationCaseSchema.index({ status: 1, submittedAt: 1 }, { name: "idx_verification_status_submitted" });
verificationCaseSchema.index({ reviewedByUserId: 1, reviewedAt: -1 }, { name: "idx_verification_reviewer_reviewed" });

export const VerificationCaseModel = getOrCreateModel("VerificationCase", verificationCaseSchema);
