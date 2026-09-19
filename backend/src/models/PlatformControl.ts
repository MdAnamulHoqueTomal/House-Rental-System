import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export const PLATFORM_CONTROL_ID = "platform-control" as const;

export interface PlatformControl extends AuditTimestamps {
  _id: typeof PLATFORM_CONTROL_ID;
  superAdminUserId: Types.ObjectId;
  bootstrapCompletedAt: Date;
}

const platformControlSchema = new Schema<PlatformControl>(
  {
    _id: { type: String, required: true, enum: [PLATFORM_CONTROL_ID], default: PLATFORM_CONTROL_ID },
    superAdminUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    bootstrapCompletedAt: { type: Date, required: true },
  },
  auditedSchemaOptions,
);

platformControlSchema.index({ superAdminUserId: 1 }, { name: "uq_platform_control_super_admin", unique: true });

export const PlatformControlModel = getOrCreateModel("PlatformControl", platformControlSchema);
