import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AuditLogModel } from "../../src/models/AuditLog";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { SessionModel } from "../../src/models/Session";
import { UserModel } from "../../src/models/User";
import * as adminService from "../../src/services/admin.service";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const BASE = "/api/v1/admin-management";
const superAdminPassword = "SuperAdminPassword123!";
const actionMeta = { requestId: "test-request", ipAddress: "127.0.0.1", userAgent: "vitest" };

async function loggedInSuperAdmin() {
  const user = await UserModel.create({
    email: "super-admin@example.com",
    displayName: "Super Admin",
    passwordHash: await bcrypt.hash(superAdminPassword, 12),
    role: "SUPER_ADMIN",
    emailVerifiedAt: new Date(),
  });
  await PlatformControlModel.create({
    _id: "platform-control",
    superAdminUserId: user._id,
    bootstrapCompletedAt: new Date(),
  });
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: superAdminPassword })
    .expect(200);
  const accessToken = login.body.data.tokens.accessToken as string;
  const authorization = { Authorization: `Bearer ${accessToken}` };
  return { user, accessToken, authorization };
}

describe.sequential("Super Admin management", () => {
  beforeAll(startTestDatabase);
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("lets the signed-in Super Admin list Admins and rejects anonymous callers", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await request(app).get(BASE).set(authorization).expect(200);
    await request(app).get(BASE).expect(401);
  });

  it("invites and activates an Admin through a one-time token with no default permissions", async () => {
    const { user, authorization } = await loggedInSuperAdmin();
    await request(app)
      .post(BASE)
      .set(authorization)
      .send({
        email: "invited-admin@example.com",
        displayName: "Invited Admin",
        reason: "Add a verification reviewer for practicum operations.",
      })
      .expect(201);

    const pending = await UserModel.findOne({ email: "invited-admin@example.com" }).lean();
    expect(pending).toMatchObject({ role: "ADMIN", status: "DEACTIVATED", emailVerifiedAt: null });
    expect(pending).not.toHaveProperty("adminInvitationTokenHash");

    const reissued = await adminService.inviteAdmin(
      { id: user.id, role: "SUPER_ADMIN" },
      {
        email: "invited-admin@example.com",
        displayName: "Invited Admin",
        reason: "Reissue the pending test invitation.",
      },
      actionMeta,
    );
    const accepted = await request(app)
      .post(`${BASE}/invitations/accept`)
      .send({ token: reissued.rawToken, password: "InvitedAdminPassword123!" })
      .expect(200);
    expect(accepted.body.data.message).toMatch(/activated/i);

    await request(app)
      .post(`${BASE}/invitations/accept`)
      .send({ token: reissued.rawToken, password: "InvitedAdminPassword123!" })
      .expect(400);
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "invited-admin@example.com", password: "InvitedAdminPassword123!" })
      .expect(200);
    expect(login.body.data.user.permissions).toEqual([]);
    expect(await AuditLogModel.countDocuments({ action: "ADMIN_INVITATION_ACCEPTED" })).toBe(1);
  });

  it("grants and revokes one scoped permission idempotently and denies ordinary Admin management", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const target = await UserModel.create({
      email: "scoped-admin@example.com",
      displayName: "Scoped Admin",
      passwordHash: await bcrypt.hash("ScopedAdminPassword123!", 12),
      role: "ADMIN",
      emailVerifiedAt: new Date(),
    });
    const command = { permission: "USER_VERIFICATION", reason: "Review identity cases only." };

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request(app)
        .post(`${BASE}/${target.id}/permissions/grant`)
        .set(authorization)
        .send(command)
        .expect(200);
      expect(response.body.data.permissions).toEqual(["USER_VERIFICATION"]);
    }
    expect(await AdminPermissionGrantModel.countDocuments({ adminUserId: target._id, active: true })).toBe(1);

    const adminLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: target.email, password: "ScopedAdminPassword123!" })
      .expect(200);
    await request(app)
      .get(BASE)
      .set("Authorization", `Bearer ${adminLogin.body.data.tokens.accessToken as string}`)
      .expect(403);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request(app)
        .post(`${BASE}/${target.id}/permissions/revoke`)
        .set(authorization)
        .send({ ...command, reason: "Verification assignment ended." })
        .expect(200);
      expect(response.body.data.permissions).toEqual([]);
    }
    expect(await AuditLogModel.countDocuments({ action: "ADMIN_PERMISSION_GRANTED" })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: "ADMIN_PERMISSION_REVOKED" })).toBe(1);
  });

  it("deactivates an Admin, revokes sessions and grants, and preserves the user record", async () => {
    const { user, authorization } = await loggedInSuperAdmin();
    const target = await UserModel.create({
      email: "retired-admin@example.com",
      displayName: "Retired Admin",
      passwordHash: await bcrypt.hash("RetiredAdminPassword123!", 12),
      role: "ADMIN",
      emailVerifiedAt: new Date(),
    });
    await AdminPermissionGrantModel.create({
      adminUserId: target._id,
      permission: "LISTING_MANAGEMENT",
      grantedByUserId: user._id,
      grantReason: "Initial listing assignment.",
    });
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: target.email, password: "RetiredAdminPassword123!" })
      .expect(200);

    await request(app)
      .post(`${BASE}/${target.id}/deactivate`)
      .set(authorization)
      .send({ reason: "Seeded broad-access account retired after replacement validation." })
      .expect(200);

    expect(await UserModel.findById(target.id).lean()).toMatchObject({ role: "ADMIN", status: "DEACTIVATED" });
    expect(await AdminPermissionGrantModel.countDocuments({ adminUserId: target._id, active: true })).toBe(0);
    expect(await SessionModel.countDocuments({ userId: target._id, revokedAt: { $ne: null } })).toBeGreaterThan(0);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${login.body.data.tokens.accessToken as string}`)
      .expect(401);
    expect(await AuditLogModel.countDocuments({ action: "ADMIN_DEACTIVATED", targetId: target.id })).toBe(1);
  });
});
