import { randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AuditLogModel } from "../../src/models/AuditLog";
import { UserModel } from "../../src/models/User";
import { VerificationCaseModel } from "../../src/models/VerificationCase";
import { VerificationUploadModel } from "../../src/models/VerificationUpload";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);
const auth = (id: string, role: UserRole) => ({ Authorization: `Bearer ${token(id, role)}` });

async function createUser(role: UserRole, overrides: Record<string, unknown> = {}) {
  return UserModel.create({
    email: `user-${randomUUID()}@example.com`,
    displayName: "Phone Tester",
    passwordHash: "hash",
    role,
    status: "ACTIVE",
    emailVerifiedAt: new Date(),
    ...overrides,
  });
}

async function createReviewer() {
  const reviewer = await createUser("ADMIN", { emailVerifiedAt: null });
  await AdminPermissionGrantModel.create({
    adminUserId: reviewer._id,
    permission: "USER_VERIFICATION",
    grantedByUserId: reviewer._id,
    grantReason: "Test review authority",
  });
  return reviewer;
}

async function privateDocument(applicantUserId: string) {
  const now = new Date();
  const upload = await VerificationUploadModel.create({
    applicantUserId,
    publicId: `verification/${randomUUID()}`,
    version: 1,
    mimeType: "image/jpeg",
    sizeBytes: 2048,
    checksumSha256: "a".repeat(64),
    verifiedAt: now,
    expiresAt: new Date(now.getTime() + 86_400_000),
  });
  return upload.id as string;
}

function submitVerification(user: { id: string }, role: UserRole, documentId: string) {
  return request(app)
    .post("/api/v1/verification-cases")
    .set(auth(user.id, role))
    .send({ documentUploadIds: [documentId] });
}

function setPhone(
  user: { id: string; updatedAt: Date },
  role: UserRole,
  phoneNumber: string,
  updatedAt = user.updatedAt,
) {
  return request(app)
    .patch("/api/v1/auth/profile/phone")
    .set(auth(user.id, role))
    .send({ phoneNumber, expectedUpdatedAt: updatedAt.toISOString() });
}

describe.sequential("Client / House Owner phone number", () => {
  beforeAll(startTestDatabase);
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("normalizes a local number to E.164, stores it unverified, audits it, and returns it on /auth/me", async () => {
    const owner = await createUser("HOUSE_OWNER");

    const result = await setPhone(owner, "HOUSE_OWNER", "01712-345 678").expect(200);

    expect(result.body.data).toMatchObject({ phoneNumber: "+8801712345678", phoneVerifiedAt: null });
    const persisted = await UserModel.findById(owner._id).lean();
    expect(persisted).toMatchObject({ phoneNumber: "+8801712345678", phoneVerifiedAt: null });
    expect(await AuditLogModel.countDocuments({ action: "USER_PHONE_NUMBER_UPDATED", targetId: owner.id })).toBe(1);

    const me = await request(app).get("/api/v1/auth/me").set(auth(owner.id, "HOUSE_OWNER")).expect(200);
    expect(me.body.data.phoneNumber).toBe("+8801712345678");
  });

  it("rejects malformed numbers, extra fields, a stale profile version, and non-participant roles", async () => {
    const client = await createUser("CLIENT");
    for (const phoneNumber of ["", "12345", "phone", "0171234567"]) {
      const response = await setPhone(client, "CLIENT", phoneNumber);
      expect(response.status, phoneNumber).toBeGreaterThanOrEqual(400);
      expect(response.status, phoneNumber).toBeLessThan(500);
    }
    const extra = await request(app)
      .patch("/api/v1/auth/profile/phone")
      .set(auth(client.id, "CLIENT"))
      .send({ phoneNumber: "01712345678", expectedUpdatedAt: client.updatedAt.toISOString(), phoneVerifiedAt: "x" });
    expect(extra.status).toBeGreaterThanOrEqual(400);
    expect((await UserModel.findById(client._id).lean())?.phoneNumber).toBeNull();

    await setPhone(client, "CLIENT", "01712345678", new Date(client.updatedAt.getTime() - 1000)).expect(409);

    const admin = await createUser("ADMIN");
    await setPhone(admin, "ADMIN", "01712345678").expect(403);
    await request(app).patch("/api/v1/auth/profile/phone").send({}).expect(401);
  });

  it("requires a phone number before identity documents can be submitted", async () => {
    const client = await createUser("CLIENT");
    const documentId = await privateDocument(client.id);

    const blocked = await submitVerification(client, "CLIENT", documentId).expect(409);
    expect(blocked.body.error.code).toBe("PHONE_NUMBER_REQUIRED");
    expect(await VerificationCaseModel.countDocuments()).toBe(0);

    const saved = await setPhone(client, "CLIENT", "01712345678").expect(200);
    expect(saved.body.data.phoneNumber).toBe("+8801712345678");
    await submitVerification(client, "CLIENT", documentId).expect(201);
  });

  it("shows the submitted number to the reviewer and marks it verified only when staff approve", async () => {
    const owner = await createUser("HOUSE_OWNER", { phoneNumber: "+8801712345678" });
    const reviewer = await createReviewer();
    await submitVerification(owner, "HOUSE_OWNER", await privateDocument(owner.id)).expect(201);
    const submitted = await VerificationCaseModel.findOne({ applicantUserId: owner._id }).lean();
    expect(submitted?.phoneNumber).toBe("+8801712345678");
    expect((await UserModel.findById(owner._id).lean())?.phoneVerifiedAt).toBeNull();

    const queue = await request(app)
      .get("/api/v1/verification-cases/review-queue")
      .set(auth(reviewer.id, "ADMIN"))
      .expect(200);
    expect(queue.body.data.verificationCases[0]).toMatchObject({ phoneNumber: "+8801712345678" });

    await request(app)
      .patch(`/api/v1/verification-cases/${submitted!._id}/review`)
      .set(auth(reviewer.id, "ADMIN"))
      .send({ status: "APPROVED" })
      .expect(200);

    const approved = await UserModel.findById(owner._id).lean();
    expect(approved?.verificationStatus).toBe("APPROVED");
    expect(approved?.phoneVerifiedAt).toBeInstanceOf(Date);
    const me = await request(app).get("/api/v1/auth/me").set(auth(owner.id, "HOUSE_OWNER")).expect(200);
    expect(me.body.data.phoneVerifiedAt).toEqual(expect.any(String));
  });

  it("does not verify the phone on a rejection", async () => {
    const client = await createUser("CLIENT", { phoneNumber: "+8801712345678" });
    const reviewer = await createReviewer();
    await submitVerification(client, "CLIENT", await privateDocument(client.id)).expect(201);
    const verificationCase = await VerificationCaseModel.findOne({ applicantUserId: client._id }).lean();

    await request(app)
      .patch(`/api/v1/verification-cases/${verificationCase!._id}/review`)
      .set(auth(reviewer.id, "ADMIN"))
      .send({ status: "REJECTED", rejectionReason: "Document image is unreadable." })
      .expect(200);

    expect(await UserModel.findById(client._id).lean()).toMatchObject({
      verificationStatus: "REJECTED",
      phoneVerifiedAt: null,
    });
  });

  it("sends an approved account back to unverified when its phone number changes", async () => {
    const owner = await createUser("HOUSE_OWNER", {
      phoneNumber: "+8801712345678",
      phoneVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });

    const result = await setPhone(owner, "HOUSE_OWNER", "01812345678").expect(200);

    expect(result.body.data).toMatchObject({
      phoneNumber: "+8801812345678",
      phoneVerifiedAt: null,
      verificationStatus: null,
    });
    const audit = await AuditLogModel.findOne({ action: "USER_PHONE_NUMBER_UPDATED", targetId: owner.id }).lean();
    expect(audit?.safeBefore).toMatchObject({ phoneVerified: true, verificationStatus: "APPROVED" });
    expect(audit?.safeAfter).toMatchObject({ phoneVerified: false, verificationStatus: null });
  });

  it("treats saving the same number again as a no-op that keeps verification", async () => {
    const client = await createUser("CLIENT", {
      phoneNumber: "+8801712345678",
      phoneVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });

    const result = await setPhone(client, "CLIENT", "01712345678").expect(200);

    expect(result.body.data).toMatchObject({ verificationStatus: "APPROVED", phoneNumber: "+8801712345678" });
    expect(result.body.data.phoneVerifiedAt).toEqual(expect.any(String));
    expect(await AuditLogModel.countDocuments({ action: "USER_PHONE_NUMBER_UPDATED" })).toBe(0);
  });

  it("refuses a number change while a verification case is awaiting review", async () => {
    const client = await createUser("CLIENT", { phoneNumber: "+8801712345678" });
    await submitVerification(client, "CLIENT", await privateDocument(client.id)).expect(201);
    const current = await UserModel.findById(client._id).lean();

    const blocked = await setPhone({ id: client.id, updatedAt: current!.updatedAt }, "CLIENT", "01812345678").expect(
      409,
    );

    expect(blocked.body.error.code).toBe("PHONE_CHANGE_BLOCKED_PENDING_REVIEW");
    expect((await UserModel.findById(client._id).lean())?.phoneNumber).toBe("+8801712345678");
  });

  it("does not copy the phone number into the audit record", async () => {
    const client = await createUser("CLIENT");
    await setPhone(client, "CLIENT", "01712345678").expect(200);

    const audit = await AuditLogModel.findOne({ action: "USER_PHONE_NUMBER_UPDATED" }).lean();
    expect(JSON.stringify(audit)).not.toContain("8801712345678");
  });
});
