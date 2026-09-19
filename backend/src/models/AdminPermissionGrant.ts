import { ADMIN_PERMISSIONS, type AdminPermission } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface AdminPermissionGrant extends AuditTimestamps {
  adminUserId: Types.ObjectId;
  permission: AdminPermission;
  grantedByUserId: Types.ObjectId;
  grantReason: string;
  active: boolean;
  revokedAt: Date | null;
  revokedByUserId: Types.ObjectId | null;
  revokeReason: string | null;
}

const adminPermissionGrantSchema = new Schema<AdminPermissionGrant>(
  {
    adminUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    permission: { type: String, required: true, enum: ADMIN_PERMISSIONS },
    grantedByUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    grantReason: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
    active: { type: Boolean, required: true, default: true },
    revokedAt: { type: Date, default: null },
    revokedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    revokeReason: { type: String, trim: true, maxlength: 500, default: null },
  },
  auditedSchemaOptions,
);

adminPermissionGrantSchema.pre("validate", function () {
  if (this.active && (this.revokedAt || this.revokedByUserId || this.revokeReason)) {
    this.invalidate("active", "An active permission cannot contain revocation metadata.");
  }

  if (!this.active && (!this.revokedAt || !this.revokedByUserId || !this.revokeReason)) {
    this.invalidate("revokedAt", "A revoked permission requires complete revocation metadata.");
  }
});

adminPermissionGrantSchema.index(
  { adminUserId: 1, permission: 1 },
  {
    name: "uq_admin_permissions_active",
    unique: true,
    partialFilterExpression: { active: true },
  },
);
adminPermissionGrantSchema.index(
  { adminUserId: 1, active: 1, permission: 1 },
  { name: "idx_admin_permissions_lookup" },
);

export const AdminPermissionGrantModel = getOrCreateModel("AdminPermissionGrant", adminPermissionGrantSchema);
