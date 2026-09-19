import type { UserRole } from "@rental/contracts";
import type { Types } from "mongoose";

import { AuditLogModel } from "../models/AuditLog.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface AppendAuditLogInput {
  actorUserId: Types.ObjectId;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  requestId: string;
  ipHash: string;
  userAgentSummary: string;
  reason: string;
  safeBefore?: Record<string, unknown> | null;
  safeAfter?: Record<string, unknown> | null;
}

export async function appendAuditLog(input: AppendAuditLogInput, options: RepositoryWriteOptions = {}) {
  const auditLog = new AuditLogModel(input);
  await auditLog.save(sessionOption(options));
  return auditLog;
}

export function listCompleteAuditHistory(limit = 100) {
  return AuditLogModel.find().sort({ createdAt: -1, _id: -1 }).limit(Math.min(limit, 100)).lean().exec();
}

export function listAuditHistoryForTarget(targetType: string, targetId: string, limit = 100) {
  return AuditLogModel.find({ targetType, targetId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(Math.min(limit, 100))
    .lean()
    .exec();
}
