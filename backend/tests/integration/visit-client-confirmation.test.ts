import { randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AuditLogModel } from "../../src/models/AuditLog";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { NotificationModel } from "../../src/models/Notification";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const tok = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);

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

async function scenario() {
  const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`, true);
  const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`, true);
  const reviewer = await createUser("ADMIN", `reviewer-${randomUUID()}@example.com`);
  const property = await PropertyModel.create({
    ownerUserId: owner._id,
    title: "Client confirmation property",
    description: "Property for Client time-confirmation testing.",
    rentAmountMinor: 80_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewer._id,
  });
  const created = await request(app)
    .post("/api/v1/visits")
    .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
    .send({ propertyId: property.id })
    .expect(201);
  return { owner, client, visitId: created.body.data.visit.id as string };
}

async function ownerPublishes(ownerId: string, visitId: string, expectedRevision = 0) {
  const response = await request(app)
    .patch(`/api/v1/visits/${visitId}/availability`)
    .set("Authorization", `Bearer ${tok(ownerId, "HOUSE_OWNER")}`)
    .send({
      timezone: "Asia/Dhaka",
      windows: [
        { startAt: hoursFromNow(25).toISOString(), endAt: hoursFromNow(27).toISOString() },
        { startAt: hoursFromNow(49).toISOString(), endAt: hoursFromNow(51).toISOString() },
      ],
      expectedRevision,
    })
    .expect(200);
  return response.body.data.visit as {
    availabilityRevision: number;
    ownerAvailability: { windows: Array<{ startAt: string; endAt: string }> };
  };
}

describe.sequential("Client confirms a time the Owner published", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([VisitRequestModel.createIndexes(), ClientVisitQuotaModel.createIndexes()]);
  });
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("fixes the schedule to a slot inside the Owner's window, locks availability, audits, and notifies the Owner", async () => {
    const { owner, client, visitId } = await scenario();
    const published = await ownerPublishes(owner.id, visitId);
    const slotStart = new Date(published.ownerAvailability.windows[0]!.startAt).getTime() + 30 * 60_000;

    const response = await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        scheduledFor: new Date(slotStart).toISOString(),
        expectedAvailabilityRevision: published.availabilityRevision,
      })
      .expect(200);

    expect(response.body.data.visit).toMatchObject({
      status: "DATE_CONFIRMED",
      scheduledFor: new Date(slotStart).toISOString(),
    });
    expect(response.body.data.visit.clientAvailability.windows).toEqual([
      { startAt: new Date(slotStart).toISOString(), endAt: new Date(slotStart + 30 * 60_000).toISOString() },
    ]);

    await request(app)
      .patch(`/api/v1/visits/${visitId}/availability`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send({
        timezone: "Asia/Dhaka",
        windows: [
          { startAt: hoursFromNow(30).toISOString(), endAt: hoursFromNow(31).toISOString() },
          { startAt: hoursFromNow(52).toISOString(), endAt: hoursFromNow(53).toISOString() },
        ],
        expectedRevision: published.availabilityRevision,
      })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_AVAILABILITY_LOCKED"));

    const audit = await AuditLogModel.findOne({ action: "VISIT_DATE_CONFIRMED_BY_CLIENT", targetId: visitId }).lean();
    expect(audit).toMatchObject({ actorRole: "CLIENT", safeAfter: { status: "DATE_CONFIRMED" } });
    expect(await NotificationModel.countDocuments({ recipientUserId: owner._id, title: "Visit date confirmed" })).toBe(
      1,
    );
  });

  it("rejects confirmation while the Owner has not shared any times", async () => {
    const { client, visitId } = await scenario();
    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ scheduledFor: hoursFromNow(30).toISOString(), expectedAvailabilityRevision: 0 })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_OWNER_AVAILABILITY_REQUIRED"));
  });

  it("rejects a time outside the Owner's windows, including a slot that straddles a window end", async () => {
    const { owner, client, visitId } = await scenario();
    const published = await ownerPublishes(owner.id, visitId);
    const confirm = (scheduledFor: Date) =>
      request(app)
        .post(`/api/v1/visits/${visitId}/confirm-time`)
        .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
        .send({
          scheduledFor: scheduledFor.toISOString(),
          expectedAvailabilityRevision: published.availabilityRevision,
        });

    await confirm(hoursFromNow(72))
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_TIME_NOT_OFFERED"));
    const windowEnd = new Date(published.ownerAvailability.windows[0]!.endAt).getTime();
    await confirm(new Date(windowEnd - 15 * 60_000))
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_TIME_NOT_OFFERED"));
    expect((await VisitRequestModel.findById(visitId).lean())?.status).toBe("PENDING");
  });

  it("rejects a stale availability revision so the Owner's latest offer always wins", async () => {
    const { owner, client, visitId } = await scenario();
    const published = await ownerPublishes(owner.id, visitId);
    await ownerPublishes(owner.id, visitId, published.availabilityRevision);
    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({
        scheduledFor: published.ownerAvailability.windows[0]!.startAt,
        expectedAvailabilityRevision: published.availabilityRevision,
      })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_AVAILABILITY_STALE"));
  });

  it("does not let the Owner or an unrelated Client confirm", async () => {
    const { owner, visitId } = await scenario();
    const published = await ownerPublishes(owner.id, visitId);
    const body = {
      scheduledFor: published.ownerAvailability.windows[0]!.startAt,
      expectedAvailabilityRevision: published.availabilityRevision,
    };
    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(owner.id, "HOUSE_OWNER")}`)
      .send(body)
      .expect(403);
    const stranger = await createUser("CLIENT", `stranger-${randomUUID()}@example.com`, true);
    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(stranger.id, "CLIENT")}`)
      .send(body)
      .expect(404);
  });

  it("enforces the 24-hour lead time at confirmation, not only when the Owner published", async () => {
    const { owner, client, visitId } = await scenario();
    const published = await ownerPublishes(owner.id, visitId);
    const soon = hoursFromNow(2);
    await VisitRequestModel.collection.updateOne(
      { _id: new Types.ObjectId(visitId) },
      { $set: { "ownerAvailability.windows": [{ startAt: soon, endAt: hoursFromNow(4) }] } },
    );
    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-time`)
      .set("Authorization", `Bearer ${tok(client.id, "CLIENT")}`)
      .send({ scheduledFor: soon.toISOString(), expectedAvailabilityRevision: published.availabilityRevision })
      .expect(400)
      .expect(({ body }) => expect(body.error.code).toBe("VISIT_AVAILABILITY_INVALID"));
  });
});
