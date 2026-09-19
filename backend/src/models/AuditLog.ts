import { USER_ROLES, type UserRole } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import {
  auditedSchemaOptions,
  getOrCreateModel,
  protectAppendOnlyCollection,
  type AuditTimestamps,
} from "./model-helpers.js";

export interface AuditLog extends AuditTimestamps {
  actorUserId: Types.ObjectId;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  requestId: string;
  ipHash: string;
  userAgentSummary: string;
  reason: string;
  safeBefore: Record<string, unknown> | null;
  safeAfter: Record<string, unknown> | null;
}

const auditLogSchema = new Schema<AuditLog>(
  {
    actorUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    actorRole: { type: String, required: true, enum: USER_ROLES },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    targetType: { type: String, required: true, trim: true, maxlength: 120 },
    targetId: { type: String, required: true, trim: true, maxlength: 160 },
    requestId: { type: String, required: true, trim: true, maxlength: 160 },
    ipHash: { type: String, required: true, select: false },
    userAgentSummary: { type: String, required: true, maxlength: 300 },
    reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
    safeBefore: { type: Schema.Types.Mixed, default: null },
    safeAfter: { type: Schema.Types.Mixed, default: null },
  },
  auditedSchemaOptions,
);

auditLogSchema.index({ actorUserId: 1, createdAt: -1 }, { name: "idx_audit_actor_created" });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 }, { name: "idx_audit_target_created" });
auditLogSchema.index({ action: 1, createdAt: -1 }, { name: "idx_audit_action_created" });
auditLogSchema.index({ requestId: 1 }, { name: "idx_audit_request" });
protectAppendOnlyCollection(auditLogSchema, "AuditLog");

export const AuditLogModel = getOrCreateModel("AuditLog", auditLogSchema);
