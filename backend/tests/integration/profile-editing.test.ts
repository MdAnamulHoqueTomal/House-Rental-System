import { randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AuditLogModel } from "../../src/models/AuditLog";
import { UserModel } from "../../src/models/User";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string, role: UserRole = "CLIENT") =>
  signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

async function createActiveUser(overrides: Record<string, unknown> = {}) {
  return UserModel.create({
    email: `user-${randomUUID()}@example.com`,
    displayName: "Original Name",
    passwordHash: "hash",
    role: "CLIENT",
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    verificationStatus: "APPROVED",
    ...overrides,
  });
}

function profileInput(user: { updatedAt: Date }, displayName: string, extra: Record<string, unknown> = {}) {
  return { displayName, expectedUpdatedAt: user.updatedAt.toISOString(), ...extra };
}

describe.sequential("profile editing (PCR-08)", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });
  afterEach(async () => {
    await clearTestCollections();
  });
  afterAll(async () => {
    await stopTestDatabase();
  });

  it("updates the display name and reflects it in the response", async () => {
    const user = await createActiveUser();

    const result = await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "Updated Display Name"))
      .expect(200);

    expect(result.body.data.name).toBe("Updated Display Name");
    const persisted = await UserModel.findById(user._id).lean();
    expect(persisted?.displayName).toBe("Updated Display Name");
    const audit = await AuditLogModel.findOne({ action: "USER_PROFILE_UPDATED", targetId: user.id }).lean();
    expect(audit).toMatchObject({
      actorUserId: user._id,
      actorRole: "CLIENT",
      safeBefore: { displayName: "Original Name" },
      safeAfter: { displayName: "Updated Display Name" },
    });

    const current = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .expect(200);
    expect(current.body.data.name).toBe("Updated Display Name");
  });

  it("requires authentication — rejects anonymous requests", async () => {
    await request(app)
      .patch("/api/v1/auth/profile")
      .send({ displayName: "Should Be Rejected", expectedUpdatedAt: new Date().toISOString() })
      .expect(401);
  });

  it("rejects a display name shorter than 2 characters", async () => {
    const user = await createActiveUser();

    const result = await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "X"))
      .expect(400);

    expect(result.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("rejects a display name longer than 120 characters", async () => {
    const user = await createActiveUser();

    await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "A".repeat(121)))
      .expect(400);
  });

  it("trims leading/trailing whitespace from the display name", async () => {
    const user = await createActiveUser();

    const result = await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "  Trimmed Name  "))
      .expect(200);

    expect(result.body.data.name).toBe("Trimmed Name");
  });

  it("rejects email mass assignment instead of silently ignoring it", async () => {
    const user = await createActiveUser({ email: "original@example.com" });

    await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "Valid Name", { email: "hacker@attacker.com" }))
      .expect(400);

    const persisted = await UserModel.findById(user._id).lean();
    expect(persisted?.email).toBe("original@example.com");
    expect(persisted?.displayName).toBe("Original Name");
  });

  it("rejects privileged-field mass assignment without changing account security state", async () => {
    const user = await createActiveUser({ role: "CLIENT" });

    await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(
        profileInput(user, "Valid Name", {
          role: "SUPER_ADMIN",
          status: "DEACTIVATED",
          verificationStatus: "REJECTED",
          passwordHash: "attacker-controlled",
        }),
      )
      .expect(400);

    const persisted = await UserModel.findById(user._id).lean();
    expect(persisted?.role).toBe("CLIENT");
    expect(persisted?.status).toBe("ACTIVE");
    expect(persisted?.verificationStatus).toBe("APPROVED");
    expect(persisted?.displayName).toBe("Original Name");
  });

  it("works for every authenticated role (HOUSE_OWNER, CLIENT, ADMIN)", async () => {
    for (const role of ["HOUSE_OWNER", "CLIENT", "ADMIN"] as const) {
      const user = await createActiveUser({ role });

      const result = await request(app)
        .patch("/api/v1/auth/profile")
        .set("Authorization", `Bearer ${token(user.id, role)}`)
        .send(profileInput(user, `${role} Updated Name`))
        .expect(200);

      expect(result.body.data.name).toBe(`${role} Updated Name`);
      await UserModel.deleteOne({ _id: user._id });
    }
  });

  it("returns 400 if displayName is missing entirely", async () => {
    const user = await createActiveUser();

    await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send({})
      .expect(400);
  });

  it("treats an unchanged normalized name as a no-op without audit noise", async () => {
    const user = await createActiveUser();

    const result = await request(app)
      .patch("/api/v1/auth/profile")
      .set("Authorization", `Bearer ${token(user.id)}`)
      .send(profileInput(user, "  Original Name  "))
      .expect(200);

    expect(result.body.data.updatedAt).toBe(user.updatedAt.toISOString());
    expect(await AuditLogModel.countDocuments({ action: "USER_PROFILE_UPDATED", targetId: user.id })).toBe(0);
  });

  it("rejects stale and concurrent edits through optimistic version checks", async () => {
    const user = await createActiveUser();
    const staleVersion = user.updatedAt.toISOString();
    const [first, second] = await Promise.all([
      request(app)
        .patch("/api/v1/auth/profile")
        .set("Authorization", `Bearer ${token(user.id)}`)
        .send({ displayName: "First Concurrent Name", expectedUpdatedAt: staleVersion }),
      request(app)
        .patch("/api/v1/auth/profile")
        .set("Authorization", `Bearer ${token(user.id)}`)
        .send({ displayName: "Second Concurrent Name", expectedUpdatedAt: staleVersion }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect([first, second].find((response) => response.status === 409)?.body.error.code).toBe(
      "PROFILE_UPDATE_CONFLICT",
    );
    expect(await AuditLogModel.countDocuments({ action: "USER_PROFILE_UPDATED", targetId: user.id })).toBe(1);
  });
});
