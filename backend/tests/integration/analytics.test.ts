import { randomUUID } from "node:crypto";

import bcrypt from "bcryptjs";
import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { CommissionLedgerModel } from "../../src/models/CommissionLedger";
import { DealModel } from "../../src/models/Deal";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { PropertyModel } from "../../src/models/Property";
import { PropertyViewDailyBucketModel } from "../../src/models/PropertyViewDailyBucket";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const BASE = "/api/v1/super-admin/analytics";
const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const superAdminPassword = "SuperAdminPassword123!";

function bearerFor(id: string, role: UserRole) {
  return { Authorization: `Bearer ${signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15)}` };
}

async function createUser(role: UserRole, email: string, createdAt?: Date) {
  const user = await UserModel.create({
    email,
    displayName: email.split("@")[0] ?? "User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
  });
  if (createdAt) {
    await UserModel.collection.updateOne({ _id: user._id }, { $set: { createdAt } });
  }
  return user;
}

async function loggedInSuperAdmin() {
  const user = await UserModel.create({
    email: `super-admin-${randomUUID()}@example.com`,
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
  return { user, accessToken, authorization: { Authorization: `Bearer ${accessToken}` } };
}

async function createProperty(ownerUserId: Types.ObjectId, createdAt?: Date) {
  const property = await PropertyModel.create({
    ownerUserId,
    title: `Analytics test property ${randomUUID()}`,
    description: "A complete and valid test rental property description.",
    rentAmountMinor: 100_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
  });
  if (createdAt) {
    await PropertyModel.collection.updateOne({ _id: property._id }, { $set: { createdAt } });
  }
  return property;
}

async function createDeal(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  status: "NOT_STARTED" | "AWAITING_PAYMENT" | "PAYMENT_CONFIRMED" | "CONTACT_RELEASED" | "COMPLETED" | "CANCELLED",
  createdAt?: Date,
) {
  const agent = await AgentProfileModel.create({
    employeeCode: `AGENT-${randomUUID().slice(0, 8)}`,
    displayName: "Analytics Test Agent",
    phoneEncrypted: "encrypted-phone",
  });
  const visit = await VisitRequestModel.create({
    propertyId,
    ownerUserId,
    clientUserId,
    status: "DEAL_SUCCESSFUL",
    requestedAt: new Date(Date.now() - 172_800_000),
    scheduledFor: new Date(Date.now() - 86_400_000),
    dateConfirmedAt: new Date(Date.now() - 172_800_000),
    assignedAgentProfileId: agent._id,
    agentAssignedAt: new Date(Date.now() - 86_400_000),
    visitedAt: new Date(Date.now() - 3_600_000),
    officialOutcome: "DEAL_SUCCESSFUL",
    outcomeRecordedByUserId: ownerUserId,
    outcomeRecordedAt: new Date(),
  });
  const extra =
    status === "COMPLETED"
      ? { contactReleasedAt: new Date(), completedAt: new Date() }
      : status === "CONTACT_RELEASED"
        ? { contactReleasedAt: new Date() }
        : status === "CANCELLED"
          ? { cancelledAt: new Date(), cancelledByUserId: ownerUserId, cancellationReason: "Test cancellation reason." }
          : {};
  const deal = await DealModel.create({
    propertyId,
    ownerUserId,
    clientUserId,
    successfulVisitId: visit._id,
    status,
    currency: "BDT",
    agreedRentAmountMinor: 100_000,
    commissionRuleVersion: 1,
    commissionRateBps: 1_000,
    commissionAmountMinor: 10_000,
    ownerPayoutAmountMinor: 90_000,
    ...extra,
  });
  if (createdAt) {
    await DealModel.collection.updateOne({ _id: deal._id }, { $set: { createdAt } });
  }
  return deal;
}

describe.sequential("Super Admin platform analytics (PCR-17)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      DealModel.createIndexes(),
      VisitRequestModel.createIndexes(),
      CommissionLedgerModel.createIndexes(),
      PropertyViewDailyBucketModel.createIndexes(),
      UserModel.createIndexes(),
    ]);
  });
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  const rangeQuery = "kind=CUSTOM&startDate=2024-06-01&endDate=2024-06-30&timezone=Asia%2FDhaka";
  const inRange = new Date("2024-06-15T06:00:00.000Z");
  const outOfRange = new Date("2024-05-01T06:00:00.000Z");

  it("rejects unauthenticated and non-Super-Admin access to the summary", async () => {
    await request(app).get(`${BASE}/summary?${rangeQuery}`).expect(401);

    const admin = await createUser("ADMIN", `admin-${randomUUID()}@example.com`);
    await request(app)
      .get(`${BASE}/summary?${rangeQuery}`)
      .set(bearerFor(String(admin._id), "ADMIN"))
      .expect(403);

    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    await request(app)
      .get(`${BASE}/summary?${rangeQuery}`)
      .set(bearerFor(String(client._id), "CLIENT"))
      .expect(403);
  });

  it("allows the summary for the Super Admin", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await request(app).get(`${BASE}/summary?${rangeQuery}`).set(authorization).expect(200);
  });

  it("serves the identity/financial bookings drill-down to the Super Admin only", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const admin = await createUser("ADMIN", `admin-${randomUUID()}@example.com`);
    await request(app)
      .get(`${BASE}/bookings?${rangeQuery}&page=1&limit=10`)
      .set(bearerFor(String(admin._id), "ADMIN"))
      .expect(403);

    await request(app).get(`${BASE}/bookings?${rangeQuery}&page=1&limit=10`).set(authorization).expect(200);
  });

  it("rejects a reporting range that has not started yet", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await request(app)
      .get(`${BASE}/summary?kind=YEAR&year=2999&timezone=Asia%2FDhaka`)
      .set(authorization)
      .expect(422)
      .expect(({ body }) => expect(body.error.code).toBe("ANALYTICS_RANGE_IN_FUTURE"));
  });

  it("rejects a custom range exceeding the 366-day maximum span", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await request(app)
      .get(`${BASE}/summary?kind=CUSTOM&startDate=2020-01-01&endDate=2022-01-01&timezone=Asia%2FDhaka`)
      .set(authorization)
      .expect(400)
      .expect(({ body }) => expect(body.error.code).toBe("VALIDATION_FAILED"));
  });

  it("reconciles every metric against direct database totals for a seeded range", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`, inRange);
    const client1 = await createUser("CLIENT", `client1-${randomUUID()}@example.com`, inRange);
    const client2 = await createUser("CLIENT", `client2-${randomUUID()}@example.com`, inRange);
    await createUser("HOUSE_OWNER", `owner-outside-${randomUUID()}@example.com`, outOfRange);
    await createUser("CLIENT", `client-outside-${randomUUID()}@example.com`, outOfRange);

    const propertyPending = await createProperty(owner._id, inRange);
    const propertyConfirmed = await createProperty(owner._id, inRange);
    const propertyReleased = await createProperty(owner._id, inRange);
    const propertyCompleted = await createProperty(owner._id, inRange);
    const propertyCancelled = await createProperty(owner._id, inRange);
    const propertyLegacy = await createProperty(owner._id, inRange);
    await createProperty(owner._id, outOfRange); // excluded from propertiesListed

    await createDeal(propertyPending._id, owner._id, client1._id, "AWAITING_PAYMENT", inRange);
    await createDeal(propertyConfirmed._id, owner._id, client1._id, "PAYMENT_CONFIRMED", inRange);
    await createDeal(propertyReleased._id, owner._id, client2._id, "CONTACT_RELEASED", inRange);
    await createDeal(propertyCompleted._id, owner._id, client2._id, "COMPLETED", inRange);
    await createDeal(propertyCancelled._id, owner._id, client1._id, "CANCELLED", inRange);
    await createDeal(propertyLegacy._id, owner._id, client2._id, "NOT_STARTED", inRange);
    const outOfRangeProperty = await createProperty(owner._id, outOfRange);
    await createDeal(outOfRangeProperty._id, owner._id, client1._id, "AWAITING_PAYMENT", outOfRange);

    await VisitRequestModel.create({
      propertyId: propertyPending._id,
      ownerUserId: owner._id,
      clientUserId: client1._id,
      status: "PENDING",
      requestedAt: inRange,
    });
    const visitAgent = await AgentProfileModel.create({
      employeeCode: `AGENT-${randomUUID().slice(0, 8)}`,
      displayName: "Reconciliation Test Agent",
      phoneEncrypted: "encrypted-phone",
    });
    await VisitRequestModel.create({
      propertyId: propertyConfirmed._id,
      ownerUserId: owner._id,
      clientUserId: client2._id,
      status: "VISITED",
      requestedAt: inRange,
      scheduledFor: inRange,
      dateConfirmedAt: inRange,
      assignedAgentProfileId: visitAgent._id,
      agentAssignedAt: inRange,
      visitedAt: inRange,
    });
    await VisitRequestModel.create({
      propertyId: propertyLegacy._id,
      ownerUserId: owner._id,
      clientUserId: client1._id,
      status: "PENDING",
      requestedAt: outOfRange,
    });

    const payment1 = new Types.ObjectId();
    const payment2 = new Types.ObjectId();
    await CommissionLedgerModel.create({
      dealId: new Types.ObjectId(),
      paymentId: payment1,
      propertyId: propertyConfirmed._id,
      ownerUserId: owner._id,
      clientUserId: client1._id,
      currency: "BDT",
      rentCollectedAmountMinor: 100_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 10_000,
      ownerPayoutAmountMinor: 90_000,
      confirmedAt: inRange,
    });
    await CommissionLedgerModel.create({
      dealId: new Types.ObjectId(),
      paymentId: payment2,
      propertyId: propertyReleased._id,
      ownerUserId: owner._id,
      clientUserId: client2._id,
      currency: "BDT",
      rentCollectedAmountMinor: 200_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 20_000,
      ownerPayoutAmountMinor: 180_000,
      confirmedAt: inRange,
    });
    await CommissionLedgerModel.create({
      dealId: new Types.ObjectId(),
      paymentId: new Types.ObjectId(),
      propertyId: propertyPending._id,
      ownerUserId: owner._id,
      clientUserId: client1._id,
      currency: "BDT",
      rentCollectedAmountMinor: 999_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 99_900,
      ownerPayoutAmountMinor: 899_100,
      confirmedAt: outOfRange,
    });

    await PropertyViewDailyBucketModel.create({ propertyId: propertyPending._id, dateKey: "2024-06-10", viewCount: 5 });
    await PropertyViewDailyBucketModel.create({
      propertyId: propertyConfirmed._id,
      dateKey: "2024-06-11",
      viewCount: 3,
    });
    await PropertyViewDailyBucketModel.create({ propertyId: propertyLegacy._id, dateKey: "2024-05-01", viewCount: 7 }); // outside the query range, in-range sum excludes this

    const response = await request(app).get(`${BASE}/summary?${rangeQuery}&topLimit=5`).set(authorization).expect(200);
    const summary = response.body.data as Record<string, unknown>;

    const [
      expectedPropertiesListed,
      expectedVisitRequests,
      expectedCompletedVisits,
      expectedClientsTotal,
      expectedClientsNew,
      expectedOwnersTotal,
      expectedOwnersNew,
    ] = await Promise.all([
      PropertyModel.countDocuments({ createdAt: { $gte: inRange, $lte: inRange } }).exec(),
      VisitRequestModel.countDocuments({ requestedAt: { $gte: inRange, $lte: inRange } }).exec(),
      VisitRequestModel.countDocuments({ visitedAt: { $gte: inRange, $lte: inRange } }).exec(),
      UserModel.countDocuments({ role: "CLIENT" }).exec(),
      UserModel.countDocuments({ role: "CLIENT", createdAt: { $gte: inRange, $lte: inRange } }).exec(),
      UserModel.countDocuments({ role: "HOUSE_OWNER" }).exec(),
      UserModel.countDocuments({ role: "HOUSE_OWNER", createdAt: { $gte: inRange, $lte: inRange } }).exec(),
    ]);

    // These fixtures share one exact `inRange` instant, so an equality match on that instant is a valid
    // (if narrow) stand-in for the resolved custom-range boundary, letting this assert against a truly
    // independent query rather than re-deriving the API's own range math.
    expect(summary.propertiesListed).toBe(expectedPropertiesListed);
    expect(summary.totalBookings).toBe(6);
    expect(summary.propertiesBooked).toBe(6);
    expect(summary.pendingBookings).toBe(1);
    expect(summary.successfulBookings).toBe(3);
    expect(summary.cancelledBookings).toBe(1);
    expect(summary.legacyNotStartedBookings).toBe(1);
    expect(summary.visitRequests).toBe(expectedVisitRequests);
    expect(summary.completedPropertyVisits).toBe(expectedCompletedVisits);
    expect(summary.recordedPropertyViews).toBe(8);
    expect(summary.propertyViewsDataAvailableFrom).toBe("2024-05-01");
    expect(summary.grossRentCollected).toEqual([{ currency: "BDT", amountMinor: 300_000 }]);
    expect(summary.platformCommissionRevenue).toEqual([{ currency: "BDT", amountMinor: 30_000 }]);
    expect(summary.ownerPayableLiability).toEqual([{ currency: "BDT", amountMinor: 270_000 }]);
    expect(summary.clients).toEqual({ totalAllTime: expectedClientsTotal, newInRange: expectedClientsNew });
    expect(summary.owners).toEqual({ totalAllTime: expectedOwnersTotal, newInRange: expectedOwnersNew });

    const mostBooked = summary.mostBookedProperties as Array<{ propertyId: string; count: number; rank: number }>;
    expect(mostBooked).toHaveLength(5);
    expect(mostBooked.every((row) => row.count === 1)).toBe(true);
    expect(mostBooked.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    // Every entry has an equal count, so the deterministic tie-break sorts by ascending Property id.
    const sortedIds = [...mostBooked.map((row) => row.propertyId)].sort();
    expect(mostBooked.map((row) => row.propertyId)).toEqual(sortedIds);

    const mostViewed = summary.mostViewedProperties as Array<{ propertyId: string; count: number }>;
    expect(mostViewed[0]).toMatchObject({ propertyId: String(propertyPending._id), count: 5 });
    expect(mostViewed[1]).toMatchObject({ propertyId: String(propertyConfirmed._id), count: 3 });
  });

  it("returns a paginated, safely projected bookings drill-down with no participant contact fields", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const propertyA = await createProperty(owner._id, inRange);
    const propertyB = await createProperty(owner._id, inRange);
    await createDeal(propertyA._id, owner._id, client._id, "AWAITING_PAYMENT", inRange);
    await createDeal(propertyB._id, owner._id, client._id, "PAYMENT_CONFIRMED", inRange);

    const page1 = await request(app)
      .get(`${BASE}/bookings?${rangeQuery}&page=1&limit=1`)
      .set(authorization)
      .expect(200);
    expect(page1.body.data.total).toBe(2);
    expect(page1.body.data.page).toBe(1);
    expect(page1.body.data.limit).toBe(1);
    expect(page1.body.data.bookings).toHaveLength(1);
    const row = page1.body.data.bookings[0] as Record<string, unknown>;
    expect(row).toHaveProperty("ownerDisplayName");
    expect(row).toHaveProperty("clientDisplayName");
    expect(JSON.stringify(row)).not.toContain(owner.email);
    expect(JSON.stringify(row)).not.toContain(client.email);

    const page2 = await request(app)
      .get(`${BASE}/bookings?${rangeQuery}&page=2&limit=1`)
      .set(authorization)
      .expect(200);
    expect(page2.body.data.bookings).toHaveLength(1);
    expect(page2.body.data.bookings[0].dealId).not.toBe(row.dealId);
  });
});
