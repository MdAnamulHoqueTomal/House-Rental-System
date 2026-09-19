import { VISIT_TIME_PROPOSAL_STATUSES, type UserRole, type VisitTimeProposalStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export type VisitTimeProposalParticipantRole = Extract<UserRole, "HOUSE_OWNER" | "CLIENT">;

export interface VisitTimeProposal extends AuditTimestamps {
  visitRequestId: Types.ObjectId;
  parentProposalId: Types.ObjectId | null;
  proposedByUserId: Types.ObjectId;
  proposedByRole: VisitTimeProposalParticipantRole;
  startAt: Date;
  endAt: Date;
  timezone: string;
  status: VisitTimeProposalStatus;
  expiresAt: Date;
  respondingUserId: Types.ObjectId | null;
  respondingRole: VisitTimeProposalParticipantRole | null;
  respondedAt: Date | null;
  responseReason: string | null;
  revision: number;
}

const visitTimeProposalSchema = new Schema<VisitTimeProposal>(
  {
    visitRequestId: { type: Schema.Types.ObjectId, required: true, ref: "VisitRequest", immutable: true },
    parentProposalId: { type: Schema.Types.ObjectId, ref: "VisitTimeProposal", default: null, immutable: true },
    proposedByUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    proposedByRole: { type: String, required: true, enum: ["HOUSE_OWNER", "CLIENT"], immutable: true },
    startAt: { type: Date, required: true, immutable: true },
    endAt: { type: Date, required: true, immutable: true },
    timezone: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    status: { type: String, required: true, enum: VISIT_TIME_PROPOSAL_STATUSES, default: "PENDING" },
    expiresAt: { type: Date, required: true, immutable: true },
    respondingUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    respondingRole: { type: String, enum: ["HOUSE_OWNER", "CLIENT"], default: null },
    respondedAt: { type: Date, default: null },
    responseReason: { type: String, trim: true, maxlength: 500, default: null },
    revision: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
  },
  auditedSchemaOptions,
);

visitTimeProposalSchema.pre("validate", function () {
  if (this.endAt <= this.startAt) this.invalidate("endAt", "A proposed visit time must end after it starts.");
  const isResolved = this.status !== "PENDING";
  if (isResolved && (!this.respondingUserId || !this.respondingRole || !this.respondedAt)) {
    this.invalidate("respondedAt", "A resolved proposal requires responder identity and a response timestamp.");
  }
  if ((this.status === "REJECTED" || this.status === "SUPERSEDED") && !this.responseReason) {
    this.invalidate("responseReason", "Rejecting or countering a proposal requires a reason.");
  }
  if (this.respondingUserId && this.proposedByUserId.equals(this.respondingUserId)) {
    this.invalidate("respondingUserId", "A participant cannot respond to their own proposal.");
  }
});

visitTimeProposalSchema.index(
  { visitRequestId: 1 },
  { name: "uq_visit_time_proposals_pending_per_visit", unique: true, partialFilterExpression: { status: "PENDING" } },
);
visitTimeProposalSchema.index({ visitRequestId: 1, createdAt: 1 }, { name: "idx_visit_time_proposals_visit_created" });

export const VisitTimeProposalModel = getOrCreateModel("VisitTimeProposal", visitTimeProposalSchema);
