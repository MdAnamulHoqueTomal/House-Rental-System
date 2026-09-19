import { VISIT_STATUSES, type VisitStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export type OfficialVisitOutcome = "DEAL_SUCCESSFUL" | "DEAL_FAILED";

export interface VisitAvailabilityWindow {
  startAt: Date;
  endAt: Date;
}

export interface ParticipantVisitAvailability {
  timezone: string;
  windows: VisitAvailabilityWindow[];
  updatedAt: Date;
}

export interface VisitRequest extends AuditTimestamps {
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  status: VisitStatus;
  requestedAt: Date;
  viewingSlotId: Types.ObjectId | null;
  viewingSlotSeatReleasedAt: Date | null;
  scheduledFor: Date | null;
  dateConfirmedAt: Date | null;
  clientAvailability: ParticipantVisitAvailability | null;
  ownerAvailability: ParticipantVisitAvailability | null;
  availabilityRevision: number;
  assignedAgentProfileId: Types.ObjectId | null;
  agentAssignedAt: Date | null;
  assignmentRevision: number;
  visitedAt: Date | null;
  clientBookingIntentAt: Date | null;
  officialOutcome: OfficialVisitOutcome | null;
  outcomeRecordedByUserId: Types.ObjectId | null;
  outcomeRecordedAt: Date | null;
  withdrawnAt: Date | null;
}

const availabilityWindowSchema = new Schema<VisitAvailabilityWindow>(
  {
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
  },
  { _id: false },
);

const participantAvailabilitySchema = new Schema<ParticipantVisitAvailability>(
  {
    timezone: { type: String, required: true, trim: true, maxlength: 100 },
    windows: { type: [availabilityWindowSchema], required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false },
);

const visitRequestSchema = new Schema<VisitRequest>(
  {
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: "Property" },
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    clientUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    status: { type: String, required: true, enum: VISIT_STATUSES, default: "PENDING" },
    requestedAt: { type: Date, required: true },
    viewingSlotId: { type: Schema.Types.ObjectId, ref: "PropertyViewingSlot", default: null },
    viewingSlotSeatReleasedAt: { type: Date, default: null },
    scheduledFor: { type: Date, default: null },
    dateConfirmedAt: { type: Date, default: null },
    clientAvailability: { type: participantAvailabilitySchema, default: null },
    ownerAvailability: { type: participantAvailabilitySchema, default: null },
    availabilityRevision: { type: Number, required: true, min: 0, default: 0 },
    assignedAgentProfileId: { type: Schema.Types.ObjectId, ref: "AgentProfile", default: null },
    agentAssignedAt: { type: Date, default: null },
    assignmentRevision: { type: Number, required: true, min: 0, default: 0 },
    visitedAt: { type: Date, default: null },
    clientBookingIntentAt: { type: Date, default: null },
    officialOutcome: { type: String, enum: ["DEAL_SUCCESSFUL", "DEAL_FAILED"], default: null },
    outcomeRecordedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    outcomeRecordedAt: { type: Date, default: null },
    withdrawnAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

visitRequestSchema.pre("validate", function () {
  const requiresConfirmedDate = [
    "DATE_CONFIRMED",
    "AGENT_ASSIGNED",
    "VISITED",
    "DEAL_SUCCESSFUL",
    "DEAL_FAILED",
  ].includes(this.status);
  const requiresAgent = ["AGENT_ASSIGNED", "VISITED", "DEAL_SUCCESSFUL", "DEAL_FAILED"].includes(this.status);
  const requiresVisit = ["VISITED", "DEAL_SUCCESSFUL", "DEAL_FAILED"].includes(this.status);
  const isFinalOutcome = this.status === "DEAL_SUCCESSFUL" || this.status === "DEAL_FAILED";

  if (requiresConfirmedDate && (!this.scheduledFor || !this.dateConfirmedAt)) {
    this.invalidate("dateConfirmedAt", "This visit state requires a confirmed date.");
  }
  if (requiresAgent && (!this.assignedAgentProfileId || !this.agentAssignedAt)) {
    this.invalidate("assignedAgentProfileId", "This visit state requires an assigned Agent.");
  }
  if (requiresVisit && !this.visitedAt) {
    this.invalidate("visitedAt", "This visit state requires a visit timestamp.");
  }
  if (
    isFinalOutcome &&
    (this.officialOutcome !== this.status || !this.outcomeRecordedByUserId || !this.outcomeRecordedAt)
  ) {
    this.invalidate("officialOutcome", "A final visit state requires matching official outcome metadata.");
  }
  if (this.status === "WITHDRAWN" && !this.withdrawnAt) {
    this.invalidate("withdrawnAt", "A withdrawn visit requires a withdrawal timestamp.");
  }
  if (this.viewingSlotSeatReleasedAt && (!this.viewingSlotId || this.status !== "WITHDRAWN")) {
    this.invalidate(
      "viewingSlotSeatReleasedAt",
      "A released viewing-slot seat requires a linked withdrawn visit request.",
    );
  }
  if (this.clientBookingIntentAt && !requiresVisit) {
    this.invalidate("clientBookingIntentAt", "Client booking intent requires a visit that has already occurred.");
  }
});

visitRequestSchema.index({ clientUserId: 1, status: 1, createdAt: -1 }, { name: "idx_visits_client_status_created" });
visitRequestSchema.index({ ownerUserId: 1, status: 1, scheduledFor: 1 }, { name: "idx_visits_owner_status_scheduled" });
visitRequestSchema.index(
  { assignedAgentProfileId: 1, status: 1, scheduledFor: 1 },
  { name: "idx_visits_agent_status_scheduled" },
);
visitRequestSchema.index(
  { viewingSlotId: 1, status: 1 },
  { name: "idx_visits_viewing_slot_status", partialFilterExpression: { viewingSlotId: { $type: "objectId" } } },
);
visitRequestSchema.index(
  { status: 1, availabilityRevision: 1, updatedAt: 1 },
  { name: "idx_visits_status_availability_revision" },
);
visitRequestSchema.index(
  { propertyId: 1, clientUserId: 1, createdAt: -1 },
  { name: "idx_visits_property_client_created" },
);
visitRequestSchema.index(
  { propertyId: 1, clientUserId: 1 },
  {
    name: "uq_visits_active_property_client",
    unique: true,
    partialFilterExpression: {
      status: { $in: ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"] },
    },
  },
);
/** Supports Super Admin analytics range aggregations over visit requests and completed visits. */
visitRequestSchema.index({ requestedAt: 1 }, { name: "idx_visits_requested_at" });
visitRequestSchema.index(
  { visitedAt: 1 },
  { name: "idx_visits_visited_at", partialFilterExpression: { visitedAt: { $type: "date" } } },
);

export const VisitRequestModel = getOrCreateModel("VisitRequest", visitRequestSchema);
