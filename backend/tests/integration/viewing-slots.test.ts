import { randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import type { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { PropertyModel } from "../../src/models/Property";
import { PropertyViewingSlotModel } from "../../src/models/PropertyViewingSlot";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

function isoFromNow(offsetHours: number) {
  return new Date(Date.now() + offsetHours * 3_600_000).toISOString();
}

async function createUser(role: UserRole, email: string, approved = false) {
  return UserModel.create({
    email,
    displayName: email.slice(0, email.indexOf("@")) || "Test User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
    verificationStatus: approved ? "APPROVED" : null,
  });
}

async function createActiveProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId) {
  return PropertyModel.create({
    ownerUserId,
    title: "Capacity-safe viewing property",
    description: "An active property used to verify viewing-slot capacity under concurrent requests.",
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
    viewingSlotsRequired: true,
  });
}

describe.sequential("property viewing slots (PCR-13)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      PropertyViewingSlotModel.createIndexes(),
      VisitRequestModel.createIndexes(),
      ClientVisitQuotaModel.createIndexes(),
    ]);
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("lets only an approved owner publish non-overlapping future slots for their property", async () => {
    const owner = await createUser("HOUSE_OWNER", "slot-owner@example.com", true);
    const otherOwner = await createUser("HOUSE_OWNER", "other-slot-owner@example.com", true);
    const reviewer = await createUser("ADMIN", "slot-reviewer@example.com");
    const property = await createActiveProperty(owner._id, reviewer._id);
    const input = {
      startAt: isoFromNow(48),
      endAt: isoFromNow(49),
      timezone: "Asia/Dhaka",
      capacity: 3,
      expectedScheduleRevision: 0,
    };

    await request(app)
      .post(`/api/v1/properties/${property.id}/viewing-slots`)
      .set("Authorization", `Bearer ${token(otherOwner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(409);

    const created = await request(app)
      .post(`/api/v1/properties/${property.id}/viewing-slots`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send(input)
      .expect(201);

    expect(created.body.data).toMatchObject({
      scheduleRevision: 1,
      slot: { capacity: 3, remainingCapacity: 3, reservedCount: 0, revision: 0, status: "OPEN" },
    });

    const overlap = await request(app)
      .post(`/api/v1/properties/${property.id}/viewing-slots`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ ...input, startAt: isoFromNow(48.5), endAt: isoFromNow(49.5), expectedScheduleRevision: 1 })
      .expect(409);
    expect(overlap.body.error.code).toBe("VIEWING_SLOT_OVERLAP");

    const publicDetail = await request(app).get(`/api/v1/properties/${property.id}`).expect(200);
    expect(publicDetail.body.data.property.viewingSlots).toEqual([
      expect.objectContaining({ id: created.body.data.slot.id, capacity: 3, remainingCapacity: 3, revision: 0 }),
    ]);

    const updated = await request(app)
      .patch(`/api/v1/properties/${property.id}/viewing-slots/${created.body.data.slot.id}`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        ...input,
        startAt: isoFromNow(50),
        endAt: isoFromNow(51),
        expectedSlotRevision: 0,
        expectedScheduleRevision: 1,
      })
      .expect(200);
    expect(updated.body.data).toMatchObject({ scheduleRevision: 2, slot: { revision: 1, status: "OPEN" } });

    const staleUpdate = await request(app)
      .patch(`/api/v1/properties/${property.id}/viewing-slots/${created.body.data.slot.id}`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        ...input,
        startAt: isoFromNow(52),
        endAt: isoFromNow(53),
        expectedSlotRevision: 0,
        expectedScheduleRevision: 1,
      })
      .expect(409);
    expect(staleUpdate.body.error.code).toBe("VIEWING_SCHEDULE_CONFLICT");

    const closed = await request(app)
      .post(`/api/v1/properties/${property.id}/viewing-slots/${created.body.data.slot.id}/close`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ expectedSlotRevision: 1, expectedScheduleRevision: 2 })
      .expect(200);
    expect(closed.body.data).toMatchObject({ scheduleRevision: 3, slot: { revision: 2, status: "CLOSED" } });
    expect(
      (await request(app).get(`/api/v1/properties/${property.id}`).expect(200)).body.data.property.viewingSlots,
    ).toEqual([]);
  });

  it("atomically caps concurrent selections and releases a withdrawn seat exactly once", async () => {
    const owner = await createUser("HOUSE_OWNER", "capacity-owner@example.com", true);
    const reviewer = await createUser("ADMIN", "capacity-reviewer@example.com");
    const clients = await Promise.all(
      Array.from({ length: 5 }, (_, index) => createUser("CLIENT", `capacity-client-${index}@example.com`, true)),
    );
    const property = await createActiveProperty(owner._id, reviewer._id);
    const slot = await PropertyViewingSlotModel.create({
      propertyId: property._id,
      ownerUserId: owner._id,
      startAt: new Date(isoFromNow(48)),
      endAt: new Date(isoFromNow(49)),
      timezone: "Asia/Dhaka",
      capacity: 3,
    });

    const missingSelection = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(clients[4]!.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(400);
    expect(missingSelection.body.error.code).toBe("VIEWING_SLOT_REQUIRED");

    const responses = await Promise.all(
      clients.slice(0, 4).map((client) =>
        request(app)
          .post("/api/v1/visits")
          .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
          .send({ propertyId: property.id, slotId: slot.id, expectedSlotRevision: 0 }),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([201, 201, 201, 409]);
    expect(responses.find((response) => response.status === 409)?.body.error.code).toBe("VIEWING_SLOT_FULL");
    const successful = responses.filter((response) => response.status === 201);
    expect(successful).toHaveLength(3);
    for (const response of successful) {
      expect(response.body.data.visit).toMatchObject({
        status: "PENDING",
        viewingSlotId: slot.id,
        clientAvailability: { timezone: "Asia/Dhaka" },
        ownerAvailability: { timezone: "Asia/Dhaka" },
      });
    }
    expect((await PropertyViewingSlotModel.findById(slot._id).lean())?.reservedCount).toBe(3);
    expect(await VisitRequestModel.countDocuments({ propertyId: property._id, viewingSlotId: slot._id })).toBe(3);

    const withdrawnVisit = successful[0]!.body.data.visit;
    const withdrawingClient = clients.find((client) => client.id === withdrawnVisit.clientId)!;
    const withdrawn = await request(app)
      .post(`/api/v1/visits/${withdrawnVisit.id}/withdraw`)
      .set("Authorization", `Bearer ${token(withdrawingClient.id, "CLIENT")}`)
      .expect(200);
    expect(withdrawn.body.data.visit).toMatchObject({ status: "WITHDRAWN", viewingSlotId: slot.id });
    expect(withdrawn.body.data.visit.viewingSlotSeatReleasedAt).toBeTruthy();
    expect((await PropertyViewingSlotModel.findById(slot._id).lean())?.reservedCount).toBe(2);

    await request(app)
      .post(`/api/v1/visits/${withdrawnVisit.id}/withdraw`)
      .set("Authorization", `Bearer ${token(withdrawingClient.id, "CLIENT")}`)
      .expect(409);
    expect((await PropertyViewingSlotModel.findById(slot._id).lean())?.reservedCount).toBe(2);

    await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(clients[4]!.id, "CLIENT")}`)
      .send({ propertyId: property.id, slotId: slot.id, expectedSlotRevision: 0 })
      .expect(201);
    expect((await PropertyViewingSlotModel.findById(slot._id).lean())?.reservedCount).toBe(3);
  });
});
