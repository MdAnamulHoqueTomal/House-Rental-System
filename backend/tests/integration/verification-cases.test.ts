import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AuditLogModel } from "../../src/models/AuditLog";
import { UserModel } from "../../src/models/User";
import { VerificationCaseModel } from "../../src/models/VerificationCase";
import { VerificationUploadModel } from "../../src/models/VerificationUpload";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const BASE = "/api/v1/verification-cases";
const ACCESS_SECRET = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";

function accessToken(userId: string, role: "CLIENT" | "HOUSE_OWNER" | "ADMIN") {
  return signAccessToken({ sub: userId, role, jti: randomUUID() }, ACCESS_SECRET, 15);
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
  return {
    id: upload.id,
  } as const;
}

describe.sequential("verification case routes", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("accepts an email-verified applicant's private submission without exposing documents", async () => {
    const applicant = await UserModel.create({
      email: "applicant@example.com",
      displayName: "Applicant User",
      passwordHash: "hash",
      role: "CLIENT",
      emailVerifiedAt: new Date(),
      phoneNumber: "+8801712345678",
    });

    const document = await privateDocument(applicant.id);
    const response = await request(app)
      .post(BASE)
      .set("Authorization", `Bearer ${accessToken(applicant.id, "CLIENT")}`)
      .send({ documentUploadIds: [document.id] })
      .expect(201);

    expect(response.body.data.verificationCase.status).toBe("PENDING");
    expect(response.body.data.verificationCase).not.toHaveProperty("documents");
    await expect(
      request(app)
        .post(BASE)
        .set("Authorization", `Bearer ${accessToken(applicant.id, "CLIENT")}`)
        .send({ documentUploadIds: [document.id] }),
    ).resolves.toMatchObject({ status: 409, body: { error: { code: "VERIFICATION_ALREADY_PENDING" } } });
  });

  it("rejects forged, expired, and another applicant's upload records", async () => {
    const applicant = await UserModel.create({
      email: "upload-owner@example.com",
      displayName: "Upload Owner",
      passwordHash: "hash",
      role: "CLIENT",
      emailVerifiedAt: new Date(),
      phoneNumber: "+8801712345679",
    });
    const otherApplicant = await UserModel.create({
      email: "other-owner@example.com",
      displayName: "Other Upload Owner",
      passwordHash: "hash",
      role: "CLIENT",
      emailVerifiedAt: new Date(),
    });
    const otherDocument = await privateDocument(otherApplicant.id);
    const expiredDocument = await VerificationUploadModel.create({
      applicantUserId: applicant._id,
      publicId: `verification/${randomUUID()}`,
      version: 1,
      mimeType: "image/jpeg",
      sizeBytes: 2048,
      checksumSha256: "b".repeat(64),
      verifiedAt: new Date(Date.now() - 86_400_000),
      expiresAt: new Date(Date.now() - 1),
    });

    for (const documentUploadId of [new Types.ObjectId().toString(), otherDocument.id, expiredDocument.id]) {
      await request(app)
        .post(BASE)
        .set("Authorization", `Bearer ${accessToken(applicant.id, "CLIENT")}`)
        .send({ documentUploadIds: [documentUploadId] })
        .expect(409);
    }
  });

  it("lets a permitted admin review a private pending case once and writes safe audit records", async () => {
    const applicant = await UserModel.create({
      email: "reviewee@example.com",
      displayName: "Reviewee User",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      phoneNumber: "+8801712345680",
    });
    const reviewer = await UserModel.create({
      email: "reviewer@example.com",
      displayName: "Reviewer User",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: reviewer._id,
      permission: "USER_VERIFICATION",
      grantedByUserId: reviewer._id,
      grantReason: "Test review authority",
    });
    const document = await privateDocument(applicant.id);
    const verificationCase = await VerificationCaseModel.create({
      applicantUserId: applicant._id,
      documentUploadIds: [document.id],
      submittedAt: new Date(),
    });
    await VerificationUploadModel.findByIdAndUpdate(document.id, {
      $set: { verificationCaseId: verificationCase._id },
    });

    const queue = await request(app)
      .get(`${BASE}/review-queue`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .expect(200);

    expect(queue.body.data.verificationCases).toEqual([
      expect.objectContaining({
        id: verificationCase.id,
        status: "PENDING",
        documentCount: 1,
        applicant: expect.objectContaining({
          email: applicant.email,
          name: applicant.displayName,
          role: "HOUSE_OWNER",
        }),
      }),
    ]);
    expect(queue.body.data.verificationCases[0]).not.toHaveProperty("documentUploadIds");
    expect(queue.body.data).toMatchObject({ total: 1, integrityExceptionCount: 0 });

    const documentLinks = await request(app)
      .get(`${BASE}/${verificationCase.id}/review-documents`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .expect(200);

    expect(documentLinks.body.data.documents).toEqual([
      expect.objectContaining({
        id: document.id,
        mimeType: "image/jpeg",
        sizeBytes: 2048,
        downloadUrl: expect.stringContaining("/download?"),
      }),
    ]);
    expect(documentLinks.body.data.documents[0]).not.toHaveProperty("publicId");
    expect(
      await AuditLogModel.findOne({ action: "VERIFICATION_DOCUMENTS_ACCESSED", targetId: verificationCase.id }).lean(),
    ).toMatchObject({
      safeBefore: { status: "PENDING" },
      safeAfter: expect.objectContaining({ documentCount: 1 }),
    });

    const response = await request(app)
      .patch(`${BASE}/${verificationCase.id}/review`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .send({ status: "REJECTED", rejectionReason: "Document image is unreadable." })
      .expect(200);

    expect(response.body.data.verificationCase).toMatchObject({
      status: "REJECTED",
      rejectionReason: "Document image is unreadable.",
    });
    expect(response.body.data.verificationCase).not.toHaveProperty("documents");
    expect((await UserModel.findById(applicant.id).lean())?.verificationStatus).toBe("REJECTED");
    const audit = await AuditLogModel.findOne({
      action: "VERIFICATION_CASE_REVIEWED",
      targetId: verificationCase.id,
    }).lean();
    expect(audit).toMatchObject({ action: "VERIFICATION_CASE_REVIEWED", safeBefore: { status: "PENDING" } });
    expect(audit?.safeAfter).not.toHaveProperty("documents");

    const correctedDocument = await privateDocument(applicant.id);
    const resubmission = await request(app)
      .post(BASE)
      .set("Authorization", `Bearer ${accessToken(applicant.id, "HOUSE_OWNER")}`)
      .send({ documentUploadIds: [correctedDocument.id] })
      .expect(201);
    expect(resubmission.body.data.verificationCase.status).toBe("PENDING");

    await request(app)
      .patch(`${BASE}/${verificationCase.id}/review`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .send({ status: "APPROVED" })
      .expect(409);
  });

  it("denies review access to an applicant", async () => {
    const applicant = await UserModel.create({
      email: "no-review@example.com",
      displayName: "No Review User",
      passwordHash: "hash",
      role: "CLIENT",
      emailVerifiedAt: new Date(),
    });
    await request(app)
      .get(`${BASE}/review-queue`)
      .set("Authorization", `Bearer ${accessToken(applicant.id, "CLIENT")}`)
      .expect(403);

    await request(app)
      .get(`${BASE}/${new Types.ObjectId().toString()}/review-documents`)
      .set("Authorization", `Bearer ${accessToken(applicant.id, "CLIENT")}`)
      .expect(403);
  });

  it("returns an authoritative paginated total and classifies non-actionable pending cases", async () => {
    const reviewer = await UserModel.create({
      email: "queue-reviewer@example.com",
      displayName: "Queue Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: reviewer._id,
      permission: "USER_VERIFICATION",
      grantedByUserId: reviewer._id,
      grantReason: "Queue parity test",
    });
    const applicants = await UserModel.insertMany(
      Array.from({ length: 52 }, (_, index) => ({
        email: `queue-applicant-${index}@example.com`,
        displayName: `Queue Applicant ${index}`,
        passwordHash: "hash",
        role: index % 2 === 0 ? "CLIENT" : "HOUSE_OWNER",
        status: index === 51 ? "DEACTIVATED" : "ACTIVE",
        emailVerifiedAt: new Date(),
      })),
    );
    await VerificationCaseModel.insertMany([
      ...applicants.map((applicant, index) => ({
        applicantUserId: applicant._id,
        documentUploadIds: [new Types.ObjectId()],
        submittedAt: new Date(Date.now() + index),
      })),
      {
        applicantUserId: new Types.ObjectId(),
        documentUploadIds: [new Types.ObjectId()],
        submittedAt: new Date(),
      },
    ]);

    const queue = await request(app)
      .get(`${BASE}/review-queue`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .expect(200);

    expect(queue.body.data.verificationCases).toHaveLength(50);
    expect(queue.body.data.total).toBe(51);
    expect(queue.body.data.integrityExceptionCount).toBe(2);
    expect(queue.body.data.verificationCases.every((item: { applicant: { id: string } }) => item.applicant.id)).toBe(
      true,
    );

    const inactiveCase = await VerificationCaseModel.findOne({ applicantUserId: applicants[51]!._id }).lean();
    await request(app)
      .get(`${BASE}/${inactiveCase!._id.toString()}/review-documents`)
      .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VERIFICATION_NOT_ACTIONABLE"));
  });

  it("allows only one winner when reviewers decide the same pending case concurrently", async () => {
    const applicant = await UserModel.create({
      email: "concurrent-reviewee@example.com",
      displayName: "Concurrent Reviewee",
      passwordHash: "hash",
      role: "CLIENT",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    });
    const reviewer = await UserModel.create({
      email: "concurrent-reviewer@example.com",
      displayName: "Concurrent Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: reviewer._id,
      permission: "USER_VERIFICATION",
      grantedByUserId: reviewer._id,
      grantReason: "Concurrent review test",
    });
    const verificationCase = await VerificationCaseModel.create({
      applicantUserId: applicant._id,
      documentUploadIds: [new Types.ObjectId()],
      submittedAt: new Date(),
    });
    const decide = (status: "APPROVED" | "REJECTED") =>
      request(app)
        .patch(`${BASE}/${verificationCase.id}/review`)
        .set("Authorization", `Bearer ${accessToken(reviewer.id, "ADMIN")}`)
        .send({ status, ...(status === "REJECTED" ? { rejectionReason: "Concurrent rejection test." } : {}) });

    const responses = await Promise.all([decide("APPROVED"), decide("REJECTED")]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await VerificationCaseModel.countDocuments({ _id: verificationCase._id, status: { $ne: "PENDING" } })).toBe(
      1,
    );
    expect(
      await AuditLogModel.countDocuments({ action: "VERIFICATION_CASE_REVIEWED", targetId: verificationCase.id }),
    ).toBe(1);
  });
});
