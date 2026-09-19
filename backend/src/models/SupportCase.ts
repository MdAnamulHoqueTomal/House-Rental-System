import { SUPPORT_CASE_STATUSES, type SupportCaseStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export const SUPPORT_CASE_CATEGORIES = ["GENERAL", "VERIFICATION", "PROPERTY", "VISIT", "DEAL", "PAYMENT"] as const;
export type SupportCaseCategory = (typeof SUPPORT_CASE_CATEGORIES)[number];

export interface SupportCase extends AuditTimestamps {
  requesterUserId: Types.ObjectId;
  relatedUserIds: Types.ObjectId[];
  assignedAdminUserId: Types.ObjectId | null;
  category: SupportCaseCategory;
  status: SupportCaseStatus;
  subject: string;
  description: string;
  resolutionSummary: string | null;
  resolvedAt: Date | null;
}

const supportCaseSchema = new Schema<SupportCase>(
  {
    requesterUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    relatedUserIds: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    assignedAdminUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    category: { type: String, required: true, enum: SUPPORT_CASE_CATEGORIES },
    status: { type: String, required: true, enum: SUPPORT_CASE_STATUSES, default: "OPEN" },
    subject: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    resolutionSummary: { type: String, trim: true, maxlength: 2000, default: null },
    resolvedAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

supportCaseSchema.pre("validate", function () {
  if (["RESOLVED", "CLOSED"].includes(this.status) && (!this.resolvedAt || !this.resolutionSummary)) {
    this.invalidate("resolvedAt", "Resolved or closed support cases require resolution metadata.");
  }
});

supportCaseSchema.index(
  { requesterUserId: 1, status: 1, createdAt: -1 },
  { name: "idx_support_requester_status_created" },
);
supportCaseSchema.index(
  { relatedUserIds: 1, status: 1, createdAt: -1 },
  { name: "idx_support_related_status_created" },
);
supportCaseSchema.index(
  { assignedAdminUserId: 1, status: 1, updatedAt: 1 },
  { name: "idx_support_admin_status_updated" },
);

export const SupportCaseModel = getOrCreateModel("SupportCase", supportCaseSchema);
