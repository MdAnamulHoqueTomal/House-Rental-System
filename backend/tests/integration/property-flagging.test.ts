import { randomUUID } from "node:crypto";

import request from "supertest";
import { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AuditLogModel } from "../../src/models/AuditLog";
import { DealModel } from "../../src/models/Deal";
import { NotificationModel } from "../../src/models/Notification";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";

const ownerToken = (id: string) => signAccessToken({ sub: id, role: "HOUSE_OWNER", jti: randomUUID() }, secret, 15);
const adminToken = (id: string) => signAccessToken({ sub: id, role: "ADMIN", jti: randomUUID() }, secret, 15);
const superAdminToken = (id: string, sid: string) =>
  signAccessToken({ sub: id, role: "SUPER_ADMIN", jti: randomUUID(), sid }, secret, 15);

const activePropertyInput = {
  title: "Flagging test apartment",
  description: "A sufficiently detailed property description for flagging tests.",
  rentAmountMinor: 80000,
  address: "Dhaka, Bangladesh",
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

describe.sequential("property fraud flagging (PCR-07)", () => {
  beforeAll(async () => {
    await startTestDatabase();
  });
  afterEach(async () => {
    await clearTestCollections();
  });
  afterAll(async () => {
    await stopTestDatabase();
  });

  async function setupActiveProperty() {
    const owner = await UserModel.create({
      email: "flag-owner@example.com",
      displayName: "Flag Owner",
      passwordHash: "hash",
      role: "HOUSE_OWNER",
      emailVerifiedAt: new Date(),
      verificationStatus: "APPROVED",
    });
    const reviewer = await UserModel.create({
      email: "listing-admin@example.com",
      displayName: "Listing Admin",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: reviewer._id,
      permission: "LISTING_MANAGEMENT",
      grantedByUserId: reviewer._id,
      grantReason: "Setup",
    });

    // Create and publish property through the full lifecycle
    const created = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${ownerToken(owner.id)}`)
      .send(activePropertyInput)
      .expect(201);
    const propertyId: string = created.body.data.property.id;

    await request(app)
      .post(`/api/v1/properties/${propertyId}/submit`)
      .set("Authorization", `Bearer ${ownerToken(owner.id)}`)
      .send({ termsAccepted: true })
      .expect(200);

    await request(app)
      .post(`/api/v1/properties/${propertyId}/review`)
      .set("Authorization", `Bearer ${adminToken(reviewer.id)}`)
      .send({ action: "APPROVE" })
      .expect(200);

    return { owner, reviewer, propertyId };
  }

  async function setupFraudModerator() {
    const moderator = await UserModel.create({
      email: "fraud-admin@example.com",
      displayName: "Fraud Admin",
      passwordHash: "hash",
      role: "ADMIN",
    });
    await AdminPermissionGrantModel.create({
      adminUserId: moderator._id,
      permission: "FRAUD_MODERATION",
      grantedByUserId: moderator._id,
      grantReason: "Fraud review",
    });
    return moderator;
  }

  async function setupSuperAdmin() {
    const superAdmin = await UserModel.create({
      email: "super@example.com",
      displayName: "Super Admin",
      passwordHash: "hash",
      role: "SUPER_ADMIN",
    });
    const { SessionModel } = await import("../../src/models/Session");
    const session = await SessionModel.create({
      userId: superAdmin._id,
      tokenHash: randomUUID(),
      familyId: randomUUID(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      ipHash: "testhash",
      userAgentSummary: "test-agent",
    });
    await PlatformControlModel.findByIdAndUpdate(
      "platform-control",
      { $set: { superAdminUserId: superAdmin._id } },
      { upsert: true },
    );
    return { superAdmin, sessionId: String(session._id) };
  }

  it("requires FRAUD_MODERATION permission to flag an active listing", async () => {
    const { owner, reviewer, propertyId } = await setupActiveProperty();

    // Owner cannot flag
    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${ownerToken(owner.id)}`)
      .send({ reason: "This should be denied" })
      .expect(403);

    // LISTING_MANAGEMENT admin cannot flag
    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(reviewer.id)}`)
      .send({ reason: "This should also be denied" })
      .expect(403);
  });

  it("flags an active listing, immediately removes it from public discovery, and notifies the owner", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    // Visible before flag
    await request(app).get(`/api/v1/properties/${propertyId}`).expect(200);
    const searchBefore = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9")
      .expect(200);
    expect(searchBefore.body.data.properties.some((p: { id: string }) => p.id === propertyId)).toBe(true);

    const flagged = await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraudulent listing with mismatched photos." })
      .expect(200);
    expect(flagged.body.data.property.status).toBe("FLAGGED");

    // Immediately hidden from public discovery
    await request(app).get(`/api/v1/properties/${propertyId}`).expect(404);
    const searchAfter = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9")
      .expect(200);
    expect(searchAfter.body.data.properties.some((p: { id: string }) => p.id === propertyId)).toBe(false);

    const notification = await NotificationModel.findOne({ recipientUserId: owner._id }).lean();
    expect(notification).toMatchObject({
      type: "SYSTEM",
      title: "Property temporarily removed for review",
      route: "/my-properties",
    });
    const audit = await AuditLogModel.findOne({ action: "PROPERTY_FLAGGED", targetId: propertyId }).lean();
    expect(audit).toMatchObject({
      actorUserId: moderator._id,
      actorRole: "ADMIN",
      reason: "Suspected fraudulent listing with mismatched photos.",
      safeBefore: { status: "ACTIVE" },
      safeAfter: { status: "FLAGGED" },
    });
  });

  it("requires a reason of at least 10 characters to flag a listing", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Short" })
      .expect(400);
  });

  it("rejects flagging a non-active listing (conditional transition)", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Fraudulent listing with mismatched photos." })
      .expect(200);

    // Already flagged — cannot flag again
    const duplicate = await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Trying to flag an already-flagged listing." })
      .expect(409);
    expect(duplicate.body.error.code).toBe("PROPERTY_NOT_FLAGGABLE");
  });

  it("lists the flagged queue only to the Super Admin", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraud: mismatched property photos and description." })
      .expect(200);

    // FRAUD_MODERATION admin cannot see the Super Admin queue
    await request(app)
      .get("/api/v1/properties/flagged-queue")
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .expect(403);

    const queue = await request(app)
      .get("/api/v1/properties/flagged-queue?page=1&limit=25")
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .expect(200);
    expect(queue.body.data.properties).toHaveLength(1);
    expect(queue.body.data.pagination).toEqual({ page: 1, limit: 25, total: 1 });
    expect(queue.body.data.properties[0]).toMatchObject({
      id: propertyId,
      status: "FLAGGED",
      flagContext: expect.objectContaining({
        reason: "Suspected fraud: mismatched property photos and description.",
        flaggedBy: expect.objectContaining({ email: "fraud-admin@example.com" }),
      }),
    });

    await request(app)
      .get("/api/v1/properties/flagged-queue?page=0&limit=100")
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .expect(400);
  });

  it("Super Admin can restore a flagged listing after Super Admin authorization", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraud: further review required by Super Admin." })
      .expect(200);

    const restored = await request(app)
      .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .send({ action: "RESTORE", reason: "Review completed: listing is legitimate." })
      .expect(200);
    expect(restored.body.data.property.status).toBe("ACTIVE");

    // Restored to public discovery
    await request(app).get(`/api/v1/properties/${propertyId}`).expect(200);
    const search = await request(app).get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9").expect(200);
    expect(search.body.data.properties.some((p: { id: string }) => p.id === propertyId)).toBe(true);
    expect(await AuditLogModel.exists({ action: "PROPERTY_FLAG_RESTORED", targetId: propertyId })).not.toBeNull();
    expect(await NotificationModel.exists({ recipientUserId: owner._id, title: "Property restored" })).not.toBeNull();
  });

  it("Super Admin can archive a flagged listing as the Super Admin", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Confirmed fraudulent listing: address does not exist." })
      .expect(200);

    const archived = await request(app)
      .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .send({ action: "ARCHIVE", reason: "Confirmed fraud: property archived after review." })
      .expect(200);
    expect(archived.body.data.property.status).toBe("ARCHIVED");

    // Remains hidden
    await request(app).get(`/api/v1/properties/${propertyId}`).expect(404);
    expect(await PropertyModel.countDocuments({ _id: propertyId })).toBe(1);
    expect(await AuditLogModel.exists({ action: "PROPERTY_FLAG_ARCHIVED", targetId: propertyId })).not.toBeNull();
    expect(
      await NotificationModel.exists({ recipientUserId: owner._id, title: "Property archived after safety review" }),
    ).not.toBeNull();
  });

  it("blocks enforcement archive while an active Deal reserves the property", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();
    const client = await UserModel.create({
      email: "deal-client@example.com",
      displayName: "Deal Client",
      passwordHash: "hash",
      role: "CLIENT",
    });

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraud requiring active Deal safety review." })
      .expect(200);
    await DealModel.create({
      propertyId: new Types.ObjectId(propertyId),
      ownerUserId: owner._id,
      clientUserId: client._id,
      successfulVisitId: new Types.ObjectId(),
      agreedRentAmountMinor: 80_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 8_000,
      ownerPayoutAmountMinor: 72_000,
    });

    const response = await request(app)
      .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .send({ action: "ARCHIVE", reason: "Archive requested after fraud confirmation." })
      .expect(409);
    expect(response.body.error.code).toBe("PROPERTY_ENFORCEMENT_RESTRICTED");
    expect((await PropertyModel.findById(propertyId).lean())?.status).toBe("FLAGGED");
    expect(await AuditLogModel.exists({ action: "PROPERTY_FLAG_ARCHIVED", targetId: propertyId })).toBeNull();
  });

  it("blocks enforcement archive while an active visit remains unresolved", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();
    const client = await UserModel.create({
      email: "visit-client@example.com",
      displayName: "Visit Client",
      passwordHash: "hash",
      role: "CLIENT",
    });

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraud requiring active visit safety review." })
      .expect(200);
    await VisitRequestModel.create({
      propertyId: new Types.ObjectId(propertyId),
      ownerUserId: owner._id,
      clientUserId: client._id,
      requestedAt: new Date(),
    });

    const response = await request(app)
      .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
      .set("Authorization", `Bearer ${superAdminToken(superAdmin.id, sessionId)}`)
      .send({ action: "ARCHIVE", reason: "Archive requested after fraud confirmation." })
      .expect(409);
    expect(response.body.error.code).toBe("PROPERTY_ENFORCEMENT_RESTRICTED");
    expect((await PropertyModel.findById(propertyId).lean())?.status).toBe("FLAGGED");
    expect(await AuditLogModel.exists({ action: "PROPERTY_FLAG_ARCHIVED", targetId: propertyId })).toBeNull();
  });

  it("ordinary Admin cannot resolve flagged listings (IDOR boundary)", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraudulent listing for IDOR test." })
      .expect(200);

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ action: "RESTORE", reason: "Admin trying to resolve own flag." })
      .expect(403);
  });

  it("Admin can view active fraud inventory but not the Super Admin flagged queue", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    const inventory = await request(app)
      .get("/api/v1/properties/fraud-inventory")
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .expect(200);
    expect(inventory.body.data.properties.some((p: { id: string }) => p.id === propertyId)).toBe(true);

    // Admin without FRAUD_MODERATION cannot see fraud inventory
    const { reviewer } = await setupActiveProperty();
    await request(app)
      .get("/api/v1/properties/fraud-inventory")
      .set("Authorization", `Bearer ${adminToken(reviewer.id)}`)
      .expect(403);
  });

  it("Owner cannot archive or restore a flagged property through owner routes", async () => {
    const { owner, propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Suspected fraud: owner cannot self-archive to evade review." })
      .expect(200);

    // Owner archive is blocked — the property is FLAGGED not in a normal archiveable state
    const archiveAttempt = await request(app)
      .post(`/api/v1/properties/${propertyId}/archive`)
      .set("Authorization", `Bearer ${ownerToken(owner.id)}`)
      .expect(409);
    expect(archiveAttempt.body.error.code).toBe("PROPERTY_ARCHIVE_RESTRICTED");

    // Property remains FLAGGED
    const property = await PropertyModel.findById(propertyId).lean();
    expect(property?.status).toBe("FLAGGED");
  });

  it("resolution is idempotent-safe: second concurrent resolution returns a conflict", async () => {
    const { propertyId } = await setupActiveProperty();
    const moderator = await setupFraudModerator();
    const { superAdmin, sessionId } = await setupSuperAdmin();

    await request(app)
      .post(`/api/v1/properties/${propertyId}/flag`)
      .set("Authorization", `Bearer ${adminToken(moderator.id)}`)
      .send({ reason: "Concurrent resolution conflict test for Super Admin." })
      .expect(200);

    const saToken = superAdminToken(superAdmin.id, sessionId);
    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
        .set("Authorization", `Bearer ${saToken}`)
        .send({ action: "RESTORE", reason: "First concurrent restore attempt." }),
      request(app)
        .post(`/api/v1/properties/${propertyId}/flagged-resolution`)
        .set("Authorization", `Bearer ${saToken}`)
        .send({ action: "ARCHIVE", reason: "Second concurrent archive attempt." }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);
    const conflictCode = [first, second].find((r) => r.status === 409)?.body.error.code;
    expect(["PROPERTY_FLAG_DECISION_CONFLICT", "PROPERTY_NOT_FLAGGED"]).toContain(conflictCode);
  });
});
