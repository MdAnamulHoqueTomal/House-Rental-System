import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AuditLogModel } from "../../src/models/AuditLog";
import { UserModel } from "../../src/models/User";
import * as uploadService from "../../src/services/upload.service";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string, role: "HOUSE_OWNER" | "ADMIN") =>
  signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);
const input = {
  title: "A valid owner apartment",
  description: "A sufficiently detailed property description for testing.",
  rentAmountMinor: 100000,
  address: "Dhaka",
  location: { type: "Point", coordinates: [90.4, 23.8] },
  type: "APARTMENT",
  bedrooms: 2,
  bathrooms: 1,
  viewingSlots: [
    {
      startAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      endAt: new Date(Date.now() + 49 * 60 * 60 * 1000).toISOString(),
      timezone: "Asia/Dhaka",
      capacity: 3,
    },
  ],
};

describe.sequential("property lifecycle", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });
  afterEach(async () => {
    await clearTestCollections();
  });
  afterAll(async () => {
    await stopTestDatabase();
  });
  it("requires verified ownership, then submits and publishes only through permitted review", async () => {
    const owner = await UserModel.create({
      email: "owner@example.com",
      displayName: "Verified Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const admin = await UserModel.create({
      email: "listing@example.com",
      displayName: "Listing Admin",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: admin._id,
      permission: "LISTING_MANAGEMENT",
      grantedByUserId: admin._id,
      grantReason: "Listing review",
    });
    const created = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(201);
    expect(created.body.data.property.status).toBe("DRAFT");
    const id = created.body.data.property.id;
    await request(app)
      .post(`/api/v1/properties/${id}/submit`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(200);

    await request(app).get(`/api/v1/properties/${id}`).expect(404);
    await request(app).get("/api/v1/properties/review-queue").expect(401);
    await request(app)
      .get("/api/v1/properties/review-queue")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(403);

    const currentAdmin = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
      .expect(200);
    expect(currentAdmin.body.data.permissions).toContain("LISTING_MANAGEMENT");

    const queue = await request(app)
      .get("/api/v1/properties/review-queue")
      .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
      .expect(200);
    expect(queue.body.data.properties).toHaveLength(1);
    expect(queue.body.data.properties[0]).toMatchObject({
      id,
      status: "PENDING_REVIEW",
      owner: { id: owner.id, name: "Verified Owner", email: "owner@example.com" },
    });

    const reviewed = await request(app)
      .post(`/api/v1/properties/${id}/review`)
      .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
      .send({ action: "APPROVE" })
      .expect(200);
    expect(reviewed.body.data.property.status).toBe("ACTIVE");

    const emptyQueue = await request(app)
      .get("/api/v1/properties/review-queue")
      .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
      .expect(200);
    expect(emptyQueue.body.data.properties).toEqual([]);

    const publicDetail = await request(app).get(`/api/v1/properties/${id}`).expect(200);
    expect(publicDetail.body.data.property).toMatchObject({ id, title: input.title });
    expect(publicDetail.body.data.property).not.toHaveProperty("status");
    expect(publicDetail.body.data.property).not.toHaveProperty("ownerUserId");

    const publicSearch = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9")
      .expect(200);
    expect(publicSearch.body.data.properties).toHaveLength(1);
    expect(publicSearch.body.data.properties[0].id).toBe(id);

    const archived = await request(app)
      .post(`/api/v1/properties/${id}/archive`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(archived.body.data.property.status).toBe("ARCHIVED");
    await request(app).get(`/api/v1/properties/${id}`).expect(404);

    await UserModel.updateOne({ _id: owner._id }, { $set: { verificationStatus: "PENDING" } });
    const unverifiedRestore = await request(app)
      .post(`/api/v1/properties/${id}/restore`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(403);
    expect(unverifiedRestore.body.error.code).toBe("VERIFICATION_REQUIRED");
    await UserModel.updateOne({ _id: owner._id }, { $set: { verificationStatus: "APPROVED" } });

    const restored = await request(app)
      .post(`/api/v1/properties/${id}/restore`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(restored.body.data.property).toMatchObject({
      status: "DRAFT",
      archivedAt: null,
      termsAcceptedAt: null,
      reviewedAt: null,
      reviewReason: null,
    });
    await request(app).get(`/api/v1/properties/${id}`).expect(404);
    const privateDraftSearch = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9")
      .expect(200);
    expect(privateDraftSearch.body.data.properties).toEqual([]);
    await request(app)
      .patch(`/api/v1/properties/${id}`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ title: "A restored owner apartment" })
      .expect(200);
    await request(app)
      .post(`/api/v1/properties/${id}/submit`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(200);
    await request(app)
      .post(`/api/v1/properties/${id}/review`)
      .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
      .send({ action: "APPROVE" })
      .expect(200);
    await request(app).get(`/api/v1/properties/${id}`).expect(200);

    const audit = await AuditLogModel.findOne({ action: "PROPERTY_APPROVED", targetId: id }).lean();
    expect(audit).toMatchObject({ action: "PROPERTY_APPROVED", actorUserId: admin._id });
    const lifecycleAudits = await AuditLogModel.find({
      action: { $in: ["PROPERTY_ARCHIVED", "PROPERTY_RESTORED_TO_DRAFT"] },
      targetId: id,
    }).lean();
    expect(lifecycleAudits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "PROPERTY_ARCHIVED",
          actorUserId: owner._id,
          safeBefore: { status: "ACTIVE" },
          safeAfter: { status: "ARCHIVED" },
        }),
        expect.objectContaining({
          action: "PROPERTY_RESTORED_TO_DRAFT",
          actorUserId: owner._id,
          safeBefore: { status: "ARCHIVED" },
          safeAfter: { status: "DRAFT" },
        }),
      ]),
    );
  });

  it("denies unverified owners and admins without listing-review permission", async () => {
    const unverifiedOwner = await UserModel.create({
      email: "unverified-owner@example.com",
      displayName: "Unverified Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "PENDING",
    });
    await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(unverifiedOwner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(403);

    const owner = await UserModel.create({
      email: "permission-owner@example.com",
      displayName: "Permission Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const unpermittedAdmin = await UserModel.create({
      email: "unpermitted-reviewer@example.com",
      displayName: "Unpermitted Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    const created = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(201);
    const propertyId = created.body.data.property.id;
    await request(app)
      .post(`/api/v1/properties/${propertyId}/submit`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(200);
    await request(app)
      .post(`/api/v1/properties/${propertyId}/review`)
      .set("Authorization", `Bearer ${token(unpermittedAdmin.id, "ADMIN")}`)
      .send({ action: "APPROVE" })
      .expect(403);
    await request(app)
      .get("/api/v1/properties/review-queue")
      .set("Authorization", `Bearer ${token(unpermittedAdmin.id, "ADMIN")}`)
      .expect(403);
  });

  it("accepts only verified media references and never trusts browser-supplied asset metadata", async () => {
    const owner = await UserModel.create({
      email: "media-owner@example.com",
      displayName: "Media Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const verifyUpload = vi.spyOn(uploadService, "verifyPropertyUpload").mockResolvedValue({
      publicId: `rental-platform/properties/${owner.id}/verified-image`,
      version: 3,
      secureUrl: "https://res.cloudinary.com/test/image/upload/verified-image.webp",
      format: "webp",
      width: 800,
      height: 600,
      bytes: 1000,
    });

    const response = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        ...input,
        media: [
          {
            publicId: `rental-platform/properties/${owner.id}/verified-image`,
            version: 3,
          },
        ],
      })
      .expect(201);
    expect(verifyUpload).toHaveBeenCalledWith(owner.id, `rental-platform/properties/${owner.id}/verified-image`, 3);
    expect(response.body.data.property.media).toEqual([
      expect.objectContaining({ secureUrl: "https://res.cloudinary.com/test/image/upload/verified-image.webp" }),
    ]);
    verifyUpload.mockRestore();
  });

  it("hides another owner's listing from every owner mutation", async () => {
    const owner = await UserModel.create({
      email: "first-owner@example.com",
      displayName: "First Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const otherOwner = await UserModel.create({
      email: "second-owner@example.com",
      displayName: "Second Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const created = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(201);
    const propertyId = created.body.data.property.id;

    await request(app)
      .patch(`/api/v1/properties/${propertyId}`)
      .set("Authorization", `Bearer ${token(otherOwner.id, "HOUSE_OWNER")}`)
      .send({ title: "An inaccessible property" })
      .expect(404);
    await request(app)
      .post(`/api/v1/properties/${propertyId}/submit`)
      .set("Authorization", `Bearer ${token(otherOwner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(404);
    await request(app)
      .post(`/api/v1/properties/${propertyId}/archive`)
      .set("Authorization", `Bearer ${token(otherOwner.id, "HOUSE_OWNER")}`)
      .expect(404);
    await request(app)
      .post(`/api/v1/properties/${propertyId}/restore`)
      .set("Authorization", `Bearer ${token(otherOwner.id, "HOUSE_OWNER")}`)
      .expect(404);
  });

  it("returns rejected listings to a controlled correction and resubmission path", async () => {
    const owner = await UserModel.create({
      email: "correction-owner@example.com",
      displayName: "Correction Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const reviewer = await UserModel.create({
      email: "correction-reviewer@example.com",
      displayName: "Correction Reviewer",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: reviewer._id,
      permission: "LISTING_MANAGEMENT",
      grantedByUserId: reviewer._id,
      grantReason: "Listing review",
    });
    const created = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(201);
    const propertyId = created.body.data.property.id;
    await request(app)
      .post(`/api/v1/properties/${propertyId}/submit`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(200);
    await request(app)
      .post(`/api/v1/properties/${propertyId}/review`)
      .set("Authorization", `Bearer ${token(reviewer.id, "ADMIN")}`)
      .send({ action: "REJECT", reason: "Please add a clearer address." })
      .expect(200);
    const corrected = await request(app)
      .patch(`/api/v1/properties/${propertyId}`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ address: "Dhaka North" })
      .expect(200);
    expect(corrected.body.data.property.status).toBe("DRAFT");
    const resubmitted = await request(app)
      .post(`/api/v1/properties/${propertyId}/submit`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ termsAccepted: true })
      .expect(200);
    expect(resubmitted.body.data.property.status).toBe("PENDING_REVIEW");
  });

  it("enforces the default five-listing anti-spam limit and releases a slot on archive", async () => {
    const owner = await UserModel.create({
      email: "quota-owner@example.com",
      displayName: "Quota Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const createDraft = (title: string) =>
      request(app)
        .post("/api/v1/properties")
        .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
        .send({ ...input, title });

    const created = await Promise.all(
      Array.from({ length: 5 }, (_, index) => createDraft(`Valid property listing ${index + 1}`)),
    );
    expect(created.every((response) => response.status === 201)).toBe(true);
    await createDraft("A sixth valid property listing").expect(409);
    await request(app)
      .post(`/api/v1/properties/${created[0]!.body.data.property.id}/archive`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    const replacement = await createDraft("A replacement valid property listing").expect(201);
    const blockedRestore = await request(app)
      .post(`/api/v1/properties/${created[0]!.body.data.property.id}/restore`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(409);
    expect(blockedRestore.body.error.code).toBe("PROPERTY_LIMIT_REACHED");
    await request(app)
      .post(`/api/v1/properties/${replacement.body.data.property.id}/archive`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    const restored = await request(app)
      .post(`/api/v1/properties/${created[0]!.body.data.property.id}/restore`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(restored.body.data.property.status).toBe("DRAFT");
    const repeatedRestore = await request(app)
      .post(`/api/v1/properties/${created[0]!.body.data.property.id}/restore`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(409);
    expect(repeatedRestore.body.error.code).toBe("PROPERTY_NOT_ARCHIVED");
  });

  it("allows only one concurrent restore when one owner quota slot remains", async () => {
    const owner = await UserModel.create({
      email: "restore-race-owner@example.com",
      displayName: "Restore Race Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const ownerToken = token(owner.id, "HOUSE_OWNER");
    const createDraft = (title: string) =>
      request(app)
        .post("/api/v1/properties")
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ ...input, title });
    const created = await Promise.all(
      Array.from({ length: 5 }, (_, index) => createDraft(`Concurrent restore listing ${index + 1}`)),
    );
    expect(created.every((response) => response.status === 201)).toBe(true);
    const archivedIds = [created[0]!.body.data.property.id, created[1]!.body.data.property.id];
    for (const propertyId of archivedIds) {
      await request(app)
        .post(`/api/v1/properties/${propertyId}/archive`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);
    }
    await createDraft("One replacement before concurrent restore").expect(201);

    const restoreResponses = await Promise.all(
      archivedIds.map((propertyId) =>
        request(app).post(`/api/v1/properties/${propertyId}/restore`).set("Authorization", `Bearer ${ownerToken}`),
      ),
    );
    expect(restoreResponses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(restoreResponses.find((response) => response.status === 409)?.body.error.code).toBe(
      "PROPERTY_LIMIT_REACHED",
    );

    const portfolio = await request(app)
      .get("/api/v1/properties/mine")
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);
    expect(
      portfolio.body.data.properties.filter((property: { status: string }) => property.status !== "ARCHIVED"),
    ).toHaveLength(5);
  });
});
