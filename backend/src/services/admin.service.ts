import bcrypt from "bcryptjs";
import type { AdminPermission, UserRole } from "@rental/contracts";
import { type ClientSession, Types } from "mongoose";

import {
  grantAdminPermission,
  hasActiveAdminPermission,
  listActiveAdminPermissions,
  listActiveAdminPermissionsForUsers,
  revokeAdminPermission,
  revokeAllAdminPermissions,
} from "../repositories/admin-permission.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { revokeAllUserSessions } from "../repositories/session.repository.js";
import {
  acceptAdminInvitation as acceptInvitation,
  createUser,
  deactivateActiveAdmin,
  findUserByAdminInvitationTokenHash,
  findUserByEmail,
  findUserById,
  listAdminUsers,
  renewAdminInvitation,
} from "../repositories/user.repository.js";
import { generateOpaqueToken, hashIdentifier, hashToken } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";
import { generateAdminInvitationToken } from "../utils/verification-token.js";

export interface AdminActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

interface SuperAdminActor {
  id: string;
  role: UserRole;
}

export async function listManagedAdmins() {
  const admins = await listAdminUsers();
  const grants = await listActiveAdminPermissionsForUsers(admins.map((admin) => admin._id));
  const permissionsByAdmin = new Map<string, AdminPermission[]>();
  for (const grant of grants) {
    const key = String(grant.adminUserId);
    permissionsByAdmin.set(key, [...(permissionsByAdmin.get(key) ?? []), grant.permission]);
  }
  return admins.map((admin) => ({ admin, permissions: permissionsByAdmin.get(String(admin._id)) ?? [] }));
}

export async function inviteAdmin(
  actor: SuperAdminActor,
  input: { email: string; displayName: string; reason: string },
  meta: AdminActionMeta,
) {
  const actorUserId = objectId(actor.id);
  const token = generateAdminInvitationToken();
  const existing = await findUserByEmail(input.email);

  if (existing && (existing.role !== "ADMIN" || existing.status !== "DEACTIVATED")) {
    throw new HttpError(409, "ADMIN_EMAIL_UNAVAILABLE", "That email address cannot receive an Admin invitation.");
  }

  const result = await withTransaction(async (session) => {
    const admin = existing
      ? await renewAdminInvitation(existing._id, input.displayName, token.hash, token.expiresAt, { session })
      : await createUser(
          {
            email: input.email,
            displayName: input.displayName,
            role: "ADMIN",
            status: "DEACTIVATED",
            passwordHash: await bcrypt.hash(generateOpaqueToken(32), 12),
            emailVerifiedAt: null,
            adminInvitationTokenHash: token.hash,
            adminInvitationExpiresAt: token.expiresAt,
          },
          { session },
        );
    if (!admin) throw new HttpError(409, "ADMIN_INVITATION_CONFLICT", "Admin invitation state changed.");
    if (existing) {
      await revokeAllAdminPermissions(
        existing._id,
        actorUserId,
        "Clear legacy grants before issuing a new least-privilege invitation.",
        new Date(),
        { session },
      );
    }

    await appendAuditLog(
      {
        actorUserId,
        actorRole: actor.role,
        action: existing ? "ADMIN_INVITATION_REISSUED" : "ADMIN_INVITED",
        targetType: "User",
        targetId: String(admin._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: input.reason,
        safeBefore: existing ? { status: existing.status } : null,
        safeAfter: { role: "ADMIN", status: admin.status, invitationExpiresAt: token.expiresAt.toISOString() },
      },
      { session },
    );
    return admin;
  });

  return { admin: result, rawToken: token.rawToken, expiresAt: token.expiresAt };
}

export async function acceptAdminInvitation(rawToken: string, password: string, meta: AdminActionMeta) {
  const tokenHash = hashToken(rawToken);
  const invited = await findUserByAdminInvitationTokenHash(tokenHash);
  const now = new Date();
  if (!invited || !invited.adminInvitationExpiresAt || invited.adminInvitationExpiresAt <= now) {
    throw new HttpError(400, "ADMIN_INVITATION_INVALID", "This Admin invitation is invalid or expired.");
  }
  const passwordHash = await bcrypt.hash(password, 12);

  return withTransaction(async (session) => {
    const activated = await acceptInvitation(invited._id, tokenHash, passwordHash, now, { session });
    if (!activated) throw new HttpError(409, "ADMIN_INVITATION_CONSUMED", "This Admin invitation is no longer valid.");
    await appendAuditLog(
      {
        actorUserId: invited._id,
        actorRole: "ADMIN",
        action: "ADMIN_INVITATION_ACCEPTED",
        targetType: "User",
        targetId: String(invited._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: "Admin accepted the one-time invitation and established credentials.",
        safeBefore: { status: invited.status },
        safeAfter: { status: activated.status, emailVerified: true },
      },
      { session },
    );
    return activated;
  });
}

export async function grantPermission(
  actor: SuperAdminActor,
  adminId: string,
  permission: AdminPermission,
  reason: string,
  meta: AdminActionMeta,
) {
  const actorUserId = objectId(actor.id);
  const target = await requireActiveAdmin(adminId);
  if (await hasActiveAdminPermission(target._id, permission)) return permissionResult(target._id);

  try {
    await withTransaction(async (session) => {
      await grantAdminPermission(
        { adminUserId: target._id, permission, grantedByUserId: actorUserId, grantReason: reason },
        { session },
      );
      await permissionAudit(actor, target._id, permission, reason, "ADMIN_PERMISSION_GRANTED", meta, session);
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  return permissionResult(target._id);
}

export async function revokePermission(
  actor: SuperAdminActor,
  adminId: string,
  permission: AdminPermission,
  reason: string,
  meta: AdminActionMeta,
) {
  const actorUserId = objectId(actor.id);
  const target = await requireActiveAdmin(adminId);
  await withTransaction(async (session) => {
    const revoked = await revokeAdminPermission(target._id, permission, actorUserId, reason, new Date(), { session });
    if (revoked)
      await permissionAudit(actor, target._id, permission, reason, "ADMIN_PERMISSION_REVOKED", meta, session);
  });
  return permissionResult(target._id);
}

export async function deactivateAdmin(actor: SuperAdminActor, adminId: string, reason: string, meta: AdminActionMeta) {
  const actorUserId = objectId(actor.id);
  const targetId = objectId(adminId);
  const target = await findUserById(targetId);
  if (!target || target.role !== "ADMIN") throw new HttpError(404, "NOT_FOUND", "Admin account not found.");
  if (target.status === "DEACTIVATED") return target;
  if (target.status !== "ACTIVE") {
    throw new HttpError(409, "ADMIN_STATUS_CONFLICT", "Only an active Admin can be deactivated here.");
  }

  return withTransaction(async (session) => {
    const now = new Date();
    const updated = await deactivateActiveAdmin(targetId, reason, { session });
    if (!updated) throw new HttpError(409, "ADMIN_STATUS_CONFLICT", "Admin account state changed.");
    await Promise.all([
      revokeAllUserSessions(targetId, now, { session }),
      revokeAllAdminPermissions(targetId, actorUserId, reason, now, { session }),
    ]);
    await appendAuditLog(
      {
        actorUserId,
        actorRole: actor.role,
        action: "ADMIN_DEACTIVATED",
        targetType: "User",
        targetId: String(targetId),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason,
        safeBefore: { status: target.status },
        safeAfter: { status: updated.status, sessionsRevoked: true, permissionsRevoked: true },
      },
      { session },
    );
    return updated;
  });
}

async function requireActiveAdmin(adminId: string) {
  const target = await findUserById(objectId(adminId));
  if (!target || target.role !== "ADMIN") throw new HttpError(404, "NOT_FOUND", "Admin account not found.");
  if (target.status !== "ACTIVE") throw new HttpError(409, "ADMIN_NOT_ACTIVE", "Admin account is not active.");
  return target;
}

async function permissionResult(adminUserId: Types.ObjectId) {
  const grants = await listActiveAdminPermissions(adminUserId);
  return grants.map((grant) => grant.permission);
}

async function permissionAudit(
  actor: SuperAdminActor,
  targetId: Types.ObjectId,
  permission: AdminPermission,
  reason: string,
  action: string,
  meta: AdminActionMeta,
  session: ClientSession,
) {
  await appendAuditLog(
    {
      actorUserId: objectId(actor.id),
      actorRole: actor.role,
      action,
      targetType: "AdminPermissionGrant",
      targetId: `${String(targetId)}:${permission}`,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason,
      safeBefore: { permission, active: action === "ADMIN_PERMISSION_REVOKED" },
      safeAfter: { permission, active: action === "ADMIN_PERMISSION_GRANTED" },
    },
    { session },
  );
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

function isDuplicateKey(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000;
}
