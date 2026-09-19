import { randomUUID } from "node:crypto";

import type { AdminPermission, UserRole } from "@rental/contracts";
import type { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { DealModel } from "../../src/models/Deal";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const tok = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

function isoFromNow(offsetHours: number) {
  return new Date(Date.now() + offsetHours * 3_600_000).toISOString();
}

function windowsPayload(expectedRevision = 0) {
  return {
    timezone: "Asia/Dhaka",
    windows: [
      { startAt: isoFromNow(25), endAt: isoFromNow(27) },
      { startAt: isoFromNow(49), endAt: isoFromNow(51) },
    ],
    expectedRevision,
  };
}

async function createUser(role: UserRole, email: string, approved = false) {
  return UserModel.create({
    email,
    displayName: email.split("@")[0] ?? "User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
    verificationStatus: approved ? "APPROVED" : null,
  });
}

async function createProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId, title = "PCR-10 property") {
  return PropertyModel.create({
    ownerUserId,
    title,
    description: "Property for bilateral availability testing.",
    rentAmountMinor: 80_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewerUserId,
  });
}

async function grantPermission(adminId: Types.ObjectId, permission: AdminPermission) {
  return AdminPermissionGrantModel.create({
    adminUserId: adminId,
    permission,
    grantedByUserId: adminId,
    grantReason: "PCR-10 test",
  });
}

describe.sequential("bilateral availability matching (PCR-10)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      VisitRequestModel.createIndexes(),
      DealModel.createIndexes(),
      ClientVisitQuotaModel.createIndexes(),
    ]);
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("client can submit availability on a pending visit and response includes revision", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-avail@example.com", true);
    const client = await createUser("CLIENT", "client-avail@example.com", true);
    const admin = await createUser("ADMIN", "admin-avail@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    const resp = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);

    expect(resp.body.data.visit.availabilityRevision).toBe(1);
    expect(resp.body.data.visit.clientAvailability).toMatchObject({ timezone: "Asia/Dhaka" });
    expect(resp.body.data.visit.clientAvailability.windows).toHaveLength(2);
    // No overlap yet — owner hasn't submitted
    expect(resp.body.data.visit.availabilityCandidates).toHaveLength(0);
  });

  it("owner can submit availability and computed candidates appear in response", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-cand@example.com", true);
    const client = await createUser("CLIENT", "client-cand@example.com", true);
    const admin = await createUser("ADMIN", "admin-cand@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);

    const ownerResp = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(windowsPayload(1))
      .expect(200);

    expect(ownerResp.body.data.visit.availabilityRevision).toBe(2);
    expect(ownerResp.body.data.visit.ownerAvailability).toMatchObject({ timezone: "Asia/Dhaka" });
    // Both submitted overlapping windows — candidates must appear
    expect(ownerResp.body.data.visit.availabilityCandidates.length).toBeGreaterThan(0);
    expect(ownerResp.body.data.visit.availabilityCandidateMeta).toMatchObject({
      slotMinutes: 30,
      truncated: false,
    });
  });

  it("staff can only confirm a mutually available candidate — rejects arbitrary time", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-reject@example.com", true);
    const client = await createUser("CLIENT", "client-reject@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator-reject@example.com");
    await grantPermission(coordinator._id, "VISIT_COORDINATION");
    const property = await createProperty(owner._id, coordinator._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);
    const ownerResp = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(windowsPayload(1))
      .expect(200);
    const revision = ownerResp.body.data.visit.availabilityRevision as number;

    // Arbitrary time (not a candidate)
    const arbitraryTime = isoFromNow(72);
    const rejected = await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-date`)
      .set("Authorization", `Bearer ${tok(coordinator.id, "ADMIN")}`)
      .send({ scheduledFor: arbitraryTime, expectedAvailabilityRevision: revision, reason: "Non-mutual time" })
      .expect(409);

    expect(rejected.body.error.code).toBe("VISIT_TIME_NOT_MUTUAL");
  });

  it("staff confirm-date succeeds with a candidate time from computed overlap", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-confirm@example.com", true);
    const client = await createUser("CLIENT", "client-confirm@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator-confirm@example.com");
    await grantPermission(coordinator._id, "VISIT_COORDINATION");
    const property = await createProperty(owner._id, coordinator._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);
    const ownerResp = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(windowsPayload(1))
      .expect(200);
    const { availabilityRevision, availabilityCandidates } = ownerResp.body.data.visit;

    const scheduledFor = (availabilityCandidates as Array<{ startAt: string }>)[0]!.startAt;

    const confirmed = await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-date`)
      .set("Authorization", `Bearer ${tok(coordinator.id, "ADMIN")}`)
      .send({ scheduledFor, expectedAvailabilityRevision: availabilityRevision, reason: "Mutual time confirmed" })
      .expect(200);

    expect(confirmed.body.data.visit.status).toBe("DATE_CONFIRMED");
    expect(confirmed.body.data.visit.scheduledFor).toBeTruthy();
  });

  it("stale revision on confirm-date is rejected with VISIT_AVAILABILITY_STALE", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-stale@example.com", true);
    const client = await createUser("CLIENT", "client-stale@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator-stale@example.com");
    await grantPermission(coordinator._id, "VISIT_COORDINATION");
    const property = await createProperty(owner._id, coordinator._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);
    const ownerResp = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(windowsPayload(1))
      .expect(200);
    const candidates = ownerResp.body.data.visit.availabilityCandidates as Array<{ startAt: string }>;
    const scheduledFor = candidates[0]!.startAt;

    // Send stale revision (0 instead of 2)
    const staleResult = await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-date`)
      .set("Authorization", `Bearer ${tok(coordinator.id, "ADMIN")}`)
      .send({ scheduledFor, expectedAvailabilityRevision: 0, reason: "Stale revision attempt" })
      .expect(409);

    expect(staleResult.body.error.code).toBe("VISIT_AVAILABILITY_STALE");
  });

  it("confirm-date is rejected when client availability is missing", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-noavail@example.com", true);
    const client = await createUser("CLIENT", "client-noavail@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator-noavail@example.com");
    await grantPermission(coordinator._id, "VISIT_COORDINATION");
    const property = await createProperty(owner._id, coordinator._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    // Only owner submits — client hasn't
    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(windowsPayload(0))
      .expect(200);

    const rejected = await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-date`)
      .set("Authorization", `Bearer ${tok(coordinator.id, "ADMIN")}`)
      .send({
        scheduledFor: isoFromNow(48),
        expectedAvailabilityRevision: 1,
        reason: "No client availability",
      })
      .expect(409);

    expect(rejected.body.error.code).toBe("VISIT_AVAILABILITY_REQUIRED");
  });

  it("participant cannot update a non-existent or non-owned visit", async () => {
    const impostor = await createUser("CLIENT", "impostor@example.com", true);

    await request(app)
      .patch("/api/v1/visits/000000000000000000000001/availability")
      .set("Authorization", `Bearer ${tok(impostor.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(404);
  });

  it("non-participant role cannot update availability", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-perm@example.com", true);
    const client = await createUser("CLIENT", "client-perm@example.com", true);
    const admin = await createUser("ADMIN", "admin-perm@example.com");
    await grantPermission(admin._id, "VISIT_COORDINATION");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);

    const rejected = await request(app)
      .patch(`/api/v1/visits/${visit.body.data.visit.id}/availability`)
      .set("Authorization", `Bearer ${tok(admin.id, "ADMIN")}`)
      .send(windowsPayload(0))
      .expect(403);

    expect(rejected.body.error.code).toBe("FORBIDDEN");
  });

  it("rejects availability windows shorter than 30 minutes", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-short@example.com", true);
    const client = await createUser("CLIENT", "client-short@example.com", true);
    const admin = await createUser("ADMIN", "admin-short@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);

    const rejected = await request(app)
      .patch(`/api/v1/visits/${visit.body.data.visit.id}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        timezone: "Asia/Dhaka",
        windows: [
          { startAt: isoFromNow(25), endAt: isoFromNow(25.3) }, // 18 min — too short
          { startAt: isoFromNow(49), endAt: isoFromNow(51) }, // valid second window to pass min(2)
        ],
        expectedRevision: 0,
      })
      .expect(400);

    // Zod catches end > start but 30-min minimum is a domain rule in normalizeVisitAvailability
    expect(rejected.body.error.code).toBe("VISIT_AVAILABILITY_INVALID");
  });

  it("rejects windows earlier than the 24-hour lead time", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-lead@example.com", true);
    const client = await createUser("CLIENT", "client-lead@example.com", true);
    const admin = await createUser("ADMIN", "admin-lead@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);

    const rejected = await request(app)
      .patch(`/api/v1/visits/${visit.body.data.visit.id}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        timezone: "Asia/Dhaka",
        windows: [
          { startAt: isoFromNow(1), endAt: isoFromNow(3) }, // only 1h lead — too early
          { startAt: isoFromNow(4), endAt: isoFromNow(6) }, // second window also too early; needed for min(2)
        ],
        expectedRevision: 0,
      })
      .expect(400);

    // Lead-time check is a domain rule applied after Zod passes — service throws VISIT_AVAILABILITY_INVALID
    expect(rejected.body.error.code).toBe("VISIT_AVAILABILITY_INVALID");
  });

  it("rejects overlapping windows in a single submission", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-overlap@example.com", true);
    const client = await createUser("CLIENT", "client-overlap@example.com", true);
    const admin = await createUser("ADMIN", "admin-overlap@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);

    const rejected = await request(app)
      .patch(`/api/v1/visits/${visit.body.data.visit.id}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        timezone: "Asia/Dhaka",
        windows: [
          { startAt: isoFromNow(25), endAt: isoFromNow(27) },
          { startAt: isoFromNow(26), endAt: isoFromNow(28) }, // overlaps first
        ],
        expectedRevision: 0,
      })
      .expect(400);

    expect(rejected.body.error.code).toBe("VISIT_AVAILABILITY_INVALID");
  });

  it("stale revision on availability update is rejected", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-avail-stale@example.com", true);
    const client = await createUser("CLIENT", "client-avail-stale@example.com", true);
    const admin = await createUser("ADMIN", "admin-avail-stale@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = visit.body.data.visit.id as string;

    // First update succeeds
    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0))
      .expect(200);

    // Second update with wrong (stale) revision
    const stale = await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send(windowsPayload(0)) // should be 1 now
      .expect(409);

    expect(stale.body.error.code).toBe("VISIT_AVAILABILITY_STALE");
  });

  it("invalid IANA timezone is rejected", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-tz@example.com", true);
    const client = await createUser("CLIENT", "client-tz@example.com", true);
    const admin = await createUser("ADMIN", "admin-tz@example.com");
    const property = await createProperty(owner._id, admin._id);

    const visit = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);

    const rejected = await request(app)
      .patch(`/api/v1/visits/${visit.body.data.visit.id}/availability`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        timezone: "Not/A_Valid_Timezone",
        windows: [
          { startAt: isoFromNow(25), endAt: isoFromNow(27) },
          { startAt: isoFromNow(49), endAt: isoFromNow(51) },
        ],
        expectedRevision: 0,
      })
      .expect(400);

    // Zod passes the timezone string; IANA check is done in normalizeVisitAvailability
    expect(rejected.body.error.code).toBe("VISIT_AVAILABILITY_INVALID");
  });
});
