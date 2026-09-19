import { AGENT_STATUSES, type AgentStatus } from "@rental/contracts";
import { Schema } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface AgentProfile extends AuditTimestamps {
  employeeCode: string;
  displayName: string;
  status: AgentStatus;
  available: boolean;
  phoneEncrypted: string;
  whatsappPhoneEncrypted: string | null;
  email: string | null;
  notes: string | null;
  managementRevision: number;
}

const agentProfileSchema = new Schema<AgentProfile>(
  {
    employeeCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    displayName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    status: { type: String, required: true, enum: AGENT_STATUSES, default: "ACTIVE" },
    available: { type: Boolean, required: true, default: true },
    phoneEncrypted: { type: String, required: true, select: false },
    whatsappPhoneEncrypted: { type: String, default: null, select: false },
    email: { type: String, trim: true, lowercase: true, maxlength: 320, default: null, select: false },
    notes: { type: String, trim: true, maxlength: 1000, default: null, select: false },
    managementRevision: { type: Number, required: true, default: 0, min: 0, select: false },
  },
  auditedSchemaOptions,
);

agentProfileSchema.pre("validate", function () {
  if (this.status !== "ACTIVE" && this.available) {
    this.invalidate("available", "Only an active Agent can be available for assignment.");
  }
});

agentProfileSchema.index({ employeeCode: 1 }, { name: "uq_agents_employee_code", unique: true });
agentProfileSchema.index(
  { email: 1 },
  { name: "uq_agents_email", unique: true, partialFilterExpression: { email: { $type: "string" } } },
);
agentProfileSchema.index({ status: 1, available: 1, updatedAt: 1 }, { name: "idx_agents_assignment_availability" });

export const AgentProfileModel = getOrCreateModel("AgentProfile", agentProfileSchema);
