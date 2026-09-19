import type { AdminPermission } from "@rental/contracts";
import type { Types } from "mongoose";

import { AdminPermissionGrantModel } from "../models/AdminPermissionGrant.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface GrantAdminPermissionInput {
  adminUserId: Types.ObjectId;
  permission: AdminPermission;
  grantedByUserId: Types.ObjectId;
  grantReason: string;
}

export async function grantAdminPermission(input: GrantAdminPermissionInput, options: RepositoryWriteOptions = {}) {
  const grant = new AdminPermissionGrantModel(input);
  await grant.save(sessionOption(options));
  return grant;
}

export function listActiveAdminPermissions(adminUserId: Types.ObjectId) {
  return AdminPermissionGrantModel.find({ adminUserId, active: true }).sort({ permission: 1 }).lean().exec();
}

export function listActiveAdminPermissionsForUsers(adminUserIds: Types.ObjectId[]) {
  return AdminPermissionGrantModel.find({ adminUserId: { $in: adminUserIds }, active: true })
    .sort({ adminUserId: 1, permission: 1 })
    .lean()
    .exec();
}

export async function hasActiveAdminPermission(adminUserId: Types.ObjectId, permission: AdminPermission) {
  return (await AdminPermissionGrantModel.exists({ adminUserId, permission, active: true })) !== null;
}

export function revokeAdminPermission(
  adminUserId: Types.ObjectId,
  permission: AdminPermission,
  revokedByUserId: Types.ObjectId,
  revokeReason: string,
  revokedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return AdminPermissionGrantModel.findOneAndUpdate(
    { adminUserId, permission, active: true },
    {
      $set: {
        active: false,
        revokedAt,
        revokedByUserId,
        revokeReason,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function revokeAllAdminPermissions(
  adminUserId: Types.ObjectId,
  revokedByUserId: Types.ObjectId,
  revokeReason: string,
  revokedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return AdminPermissionGrantModel.updateMany(
    { adminUserId, active: true },
    {
      $set: {
        active: false,
        revokedAt,
        revokedByUserId,
        revokeReason,
      },
    },
    sessionOption(options),
  ).exec();
}
