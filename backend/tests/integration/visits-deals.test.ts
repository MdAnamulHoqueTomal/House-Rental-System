import { randomUUID } from "node:crypto";

import type { AdminPermission, UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { AuditLogModel } from "../../src/models/AuditLog";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { DealModel } from "../../src/models/Deal";
import { NotificationModel } from "../../src/models/Notification";
import { PropertyModel } from "../../src/models/Property";
import { SystemSettingModel } from "../../src/models/SystemSetting";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { encryptPrivateField } from "../../src/utils/field-encryption";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const encryptionKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const token = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

/** Returns an ISO datetime string offset by `offsetHours` from now. */
function isoFromNow(offsetHours: number): string {
  return new Date(Date.now() + offsetHours * 3_600_000).toISOString();
}

/** Minimal valid bilateral availability payload — two non-overlapping 2-hour windows. */
function availabilityPayload(expectedRevision = 0) {
  return {
    timezone: "Asia/Dhaka",
    windows: [
      { startAt: isoFromNow(25), endAt: isoFromNow(27) },
      { startAt: isoFromNow(49), endAt: isoFromNow(51) },
    ],
    expectedRevision,
  };
}

/**
 * Submits client + owner availability and returns the revision after both submissions
 * and a `scheduledFor` ISO string that falls in the computed overlap.
 */
async function submitBilateralAvailability(
  visitId: string,
  clientId: string,
  ownerId: string,
): Promise<{ scheduledFor: string; revisionAfter: number }> {
  // Client submits — revision goes from 0 → 1
  const clientResp = await request(app)
    .patch(`/api/v1/visits/${visitId}/availability`)
    .set("Authorization", `Bearer ${token(clientId, "CLIENT")}`)
    .send(availabilityPayload(0))
    .expect(200);
  expect(clientResp.body.data.visit.availabilityRevision).toBe(1);

  // Owner submits — revision goes from 1 → 2; response includes computed candidates
  const ownerResp = await request(app)
    .patch(`/api/v1/visits/${visitId}/availability`)
    .set("Authorization", `Bearer ${token(ownerId, "HOUSE_OWNER")}`)
    .send(availabilityPayload(1))
    .expect(200);
  expect(ownerResp.body.data.visit.availabilityRevision).toBe(2);

  // Use the first computed candidate so we always pick a time the service accepts.
  const candidates = ownerResp.body.data.visit.availabilityCandidates as Array<{ startAt: string }>;
  expect(candidates.length).toBeGreaterThan(0);
  const scheduledFor = candidates[0]!.startAt;

  return { scheduledFor, revisionAfter: 2 };
}

describe.sequential("visit requests and Deal finalization", () => {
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

  it("completes the permission-scoped canonical flow and makes the Deal reservation publicly unavailable", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-flow@example.com", true);
    const client = await createUser("CLIENT", "client-flow@example.com", true);
    const secondClient = await createUser("CLIENT", "client-two-flow@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator@example.com");
    const assigner = await createUser("ADMIN", "assigner@example.com");
    const finalizer = await createUser("ADMIN", "finalizer@example.com");
    await Promise.all([
      grant(coordinator._id, "VISIT_COORDINATION"),
      grant(assigner._id, "AGENT_ASSIGNMENT"),
      grant(finalizer._id, "DEAL_FINALIZATION"),
    ]);
    const property = await createActiveProperty(owner._id, coordinator._id);
    const agent = await AgentProfileModel.create({
      employeeCode: "AGENT-FLOW",
      displayName: "Field Agent",
      email: "field-agent@example.com",
      phoneEncrypted: encryptPrivateField("+8801712345678", encryptionKey),
      whatsappPhoneEncrypted: encryptPrivateField("+8801812345678", encryptionKey),
    });
    const assignableAgents = await request(app)
      .get("/api/v1/visits/assignable-agents")
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .expect(200);
    expect(assignableAgents.body.data.agents).toEqual([
      { id: agent.id, employeeCode: "AGENT-FLOW", displayName: "Field Agent" },
    ]);
    expect(assignableAgents.body.data.agents[0]).not.toHaveProperty("phoneEncrypted");
    await request(app)
      .get("/api/v1/visits/assignable-agents")
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .expect(403);
    await SystemSettingModel.create({
      key: "COMMISSION_RATE_BPS",
      version: 3,
      value: 750,
      effectiveFrom: new Date(),
      createdByUserId: finalizer._id,
      reason: "Practicum commission policy",
    });

    const created = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = created.body.data.visit.id as string;
    expect(created.body.data.visit).toMatchObject({ propertyId: property.id, status: "PENDING" });
    const competing = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(secondClient.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const competingVisitId = competing.body.data.visit.id as string;

    const ownerVisits = await request(app)
      .get("/api/v1/visits/mine")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(ownerVisits.body.data.visits).toHaveLength(2);
    expect(ownerVisits.body.data.visits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: visitId, clientId: client.id, propertyAvailability: "AVAILABLE" }),
        expect.objectContaining({
          id: competingVisitId,
          clientId: secondClient.id,
          propertyAvailability: "AVAILABLE",
        }),
      ]),
    );

    await request(app)
      .post(`/api/v1/visits/${visitId}/assign-agent`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({ agentProfileId: agent.id, reason: "Wrong permission must fail" })
      .expect(403);

    // PCR-10: submit bilateral availability before staff confirm-date
    const { scheduledFor, revisionAfter } = await submitBilateralAvailability(visitId, client.id, owner.id);

    await request(app)
      .post(`/api/v1/visits/${visitId}/confirm-date`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({ scheduledFor, expectedAvailabilityRevision: revisionAfter, reason: "Date agreed with both participants" })
      .expect(200);
    // Compatibility: visits created before PCR-11 do not have assignmentRevision.
    await VisitRequestModel.collection.updateOne(
      { _id: new Types.ObjectId(visitId) },
      { $unset: { assignmentRevision: "" } },
    );
    const legacyQueue = await request(app)
      .get("/api/v1/visits/staff?status=DATE_CONFIRMED")
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .expect(200);
    expect(legacyQueue.body.data.visits.find((visit: { id: string }) => visit.id === visitId).assignmentRevision).toBe(
      0,
    );
    const assigned = await request(app)
      .post(`/api/v1/visits/${visitId}/assign-agent`)
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .send({ agentProfileId: agent.id, reason: "Agent assigned for the confirmed date" })
      .expect(200);
    expect(assigned.body.data.visit.assignmentRevision).toBe(1);
    const replacement = await AgentProfileModel.create({
      employeeCode: "AGENT-BACKUP",
      displayName: "Backup Field Agent",
      email: "backup-agent@example.com",
      phoneEncrypted: encryptPrivateField("+8801712345000", encryptionKey),
      whatsappPhoneEncrypted: encryptPrivateField("+8801812345000", encryptionKey),
    });
    const reassigned = await request(app)
      .post(`/api/v1/visits/${visitId}/reassign-agent`)
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .send({
        agentProfileId: replacement.id,
        expectedAssignmentRevision: 1,
        reason: "Original Agent became unavailable before attendance",
      })
      .expect(200);
    expect(reassigned.body.data.visit).toMatchObject({
      assignedAgentProfileId: replacement.id,
      assignmentRevision: 2,
    });
    await request(app)
      .post(`/api/v1/visits/${visitId}/reassign-agent`)
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .send({
        agentProfileId: agent.id,
        expectedAssignmentRevision: 1,
        reason: "Stale concurrent reassignment",
      })
      .expect(409);
    expect(await AuditLogModel.countDocuments({ action: "VISIT_AGENT_REASSIGNED", targetId: visitId })).toBe(1);
    await request(app)
      .post(`/api/v1/visits/${visitId}/mark-visited`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({ reason: "Agent attendance was confirmed" })
      .expect(200);
    const finalized = await request(app)
      .post(`/api/v1/visits/${visitId}/outcome`)
      .set("Authorization", `Bearer ${token(finalizer.id, "ADMIN")}`)
      .send({
        outcome: "DEAL_SUCCESSFUL",
        agreedRentAmountMinor: 100_000,
        reason: "Successful visit outcome verified by operations",
      })
      .expect(200);

    expect(finalized.body.data.visit.status).toBe("DEAL_SUCCESSFUL");
    expect(finalized.body.data.deal).toMatchObject({
      propertyId: property.id,
      status: "AWAITING_PAYMENT",
      commissionAmountMinor: 7_500,
      ownerPayoutAmountMinor: 92_500,
    });
    expect((await PropertyModel.findById(property._id).lean())?.status).toBe("ACTIVE");

    await request(app).get(`/api/v1/properties/${property.id}`).expect(404);
    const blockedQueue = await request(app)
      .get("/api/v1/visits/staff?status=PENDING")
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .expect(200);
    expect(blockedQueue.body.data.visits).toEqual([
      expect.objectContaining({
        id: competingVisitId,
        propertyAvailability: "RESERVED",
        status: "PENDING",
      }),
    ]);
    const archiveBlocked = await request(app)
      .post(`/api/v1/properties/${property.id}/archive`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(409);
    expect(archiveBlocked.body.error.code).toBe("PROPERTY_ARCHIVE_RESTRICTED");
    const blocked = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(secondClient.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(409);
    expect(blocked.body.error.code).toBe("PROPERTY_UNAVAILABLE");

    const cancelled = await request(app)
      .post(`/api/v1/deals/${finalized.body.data.deal.id}/cancel`)
      .set("Authorization", `Bearer ${token(finalizer.id, "ADMIN")}`)
      .send({ reason: "Payment was not received within the agreed reservation period." })
      .expect(200);
    expect(cancelled.body.data.deal.status).toBe("CANCELLED");
    const portfolio = await request(app)
      .get("/api/v1/properties/mine")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    const ownerProperty = portfolio.body.data.properties.find((item: { id: string }) => item.id === property.id);
    expect(ownerProperty.availability).toBe("UNAVAILABLE");
    const scheduled = await request(app)
      .post(`/api/v1/properties/${property.id}/availability-schedule`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        availableFrom: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        timezone: "Asia/Dhaka",
        expectedAvailabilityRevision: ownerProperty.availabilityRevision,
      })
      .expect(200);
    expect(scheduled.body.data.property.availabilityRevision).toBe(ownerProperty.availabilityRevision + 1);
    await request(app)
      .post(`/api/v1/properties/${property.id}/relist`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ expectedAvailabilityRevision: scheduled.body.data.property.availabilityRevision })
      .expect(409);
    await PropertyModel.updateOne({ _id: property._id }, { $set: { availableFrom: new Date(Date.now() - 60_000) } });
    const relisted = await request(app)
      .post(`/api/v1/properties/${property.id}/relist`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ expectedAvailabilityRevision: scheduled.body.data.property.availabilityRevision })
      .expect(200);
    expect(relisted.body.data.property.availability).toBe("AVAILABLE");
    await request(app).get(`/api/v1/properties/${property.id}`).expect(200);

    const clientDeals = await request(app)
      .get("/api/v1/deals/mine")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(200);
    const ownerDeals = await request(app)
      .get("/api/v1/deals/mine")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(clientDeals.body.data.deals).toHaveLength(1);
    expect(ownerDeals.body.data.deals[0].id).toBe(clientDeals.body.data.deals[0].id);
    // Bilateral availability and Agent reassignment remain in the append-only history.
    expect(await AuditLogModel.countDocuments({ targetId: visitId })).toBe(8);
    expect(await NotificationModel.countDocuments()).toBeGreaterThanOrEqual(10);
    expect(await NotificationModel.countDocuments({ recipientUserId: client._id })).toBeGreaterThanOrEqual(4);
    expect(await NotificationModel.countDocuments({ recipientUserId: owner._id })).toBeGreaterThanOrEqual(6);
  });

  it("rejects unverified/non-Client requests and enforces duplicate plus UTC-month quota rules", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-limits@example.com", true);
    const client = await createUser("CLIENT", "client-limits@example.com", true);
    const unverifiedClient = await createUser("CLIENT", "unverified-limits@example.com");
    const reviewer = await createUser("ADMIN", "reviewer-limits@example.com");
    const firstProperty = await createActiveProperty(owner._id, reviewer._id, "First quota property");
    const secondProperty = await createActiveProperty(owner._id, reviewer._id, "Second quota property");
    await SystemSettingModel.create({
      key: "CLIENT_MONTHLY_VISIT_LIMIT",
      version: 1,
      value: 1,
      effectiveFrom: new Date(),
      createdByUserId: reviewer._id,
      reason: "Strict integration-test limit",
    });

    await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ propertyId: firstProperty.id })
      .expect(403);
    const unverified = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(unverifiedClient.id, "CLIENT")}`)
      .send({ propertyId: firstProperty.id })
      .expect(403);
    expect(unverified.body.error.code).toBe("VERIFICATION_REQUIRED");

    const first = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ propertyId: firstProperty.id })
      .expect(201);
    const duplicate = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ propertyId: firstProperty.id })
      .expect(429);
    expect(duplicate.body.error.code).toBe("VISIT_LIMIT_REACHED");

    await request(app)
      .post(`/api/v1/visits/${first.body.data.visit.id}/withdraw`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(200);
    const limitReached = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ propertyId: secondProperty.id })
      .expect(429);
    expect(limitReached.body.error.code).toBe("VISIT_LIMIT_REACHED");
    expect((await ClientVisitQuotaModel.findOne({ clientUserId: client._id }).lean())?.requestCount).toBe(1);
  });

  it("allows only one concurrent active request for the same Client and property", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-duplicate@example.com", true);
    const client = await createUser("CLIENT", "client-duplicate@example.com", true);
    const reviewer = await createUser("ADMIN", "reviewer-duplicate@example.com");
    const property = await createActiveProperty(owner._id, reviewer._id, "Concurrent request property");

    const responses = await Promise.all(
      Array.from({ length: 2 }, () =>
        request(app)
          .post("/api/v1/visits")
          .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
          .send({ propertyId: property.id }),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(responses.find((response) => response.status === 409)?.body.error.code).toBe("VISIT_ALREADY_ACTIVE");
    expect(await VisitRequestModel.countDocuments({ propertyId: property._id, clientUserId: client._id })).toBe(1);
    expect((await ClientVisitQuotaModel.findOne({ clientUserId: client._id }).lean())?.requestCount).toBe(1);
  });

  it("creates exactly one Deal when two visited requests are finalized concurrently and stably rejects the loser (PCR-15)", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-race@example.com", true);
    const firstClient = await createUser("CLIENT", "client-race-one@example.com", true);
    const secondClient = await createUser("CLIENT", "client-race-two@example.com", true);
    const finalizer = await createUser("ADMIN", "finalizer-race@example.com");
    await grant(finalizer._id, "DEAL_FINALIZATION");
    const property = await createActiveProperty(owner._id, finalizer._id, "Concurrent Deal property");
    const agent = await AgentProfileModel.create({
      employeeCode: "AGENT-RACE",
      displayName: "Race Agent",
      phoneEncrypted: "encrypted-phone",
    });
    const visitFields = {
      propertyId: property._id,
      ownerUserId: owner._id,
      status: "VISITED" as const,
      requestedAt: new Date(),
      scheduledFor: new Date(Date.now() - 3_600_000),
      dateConfirmedAt: new Date(Date.now() - 86_400_000),
      assignedAgentProfileId: agent._id,
      agentAssignedAt: new Date(Date.now() - 86_400_000),
      visitedAt: new Date(),
    };
    const [firstVisit, secondVisit] = await VisitRequestModel.create([
      { ...visitFields, clientUserId: firstClient._id },
      { ...visitFields, clientUserId: secondClient._id },
    ]);
    // Both Clients record non-authoritative booking intent first — proves intent alone never creates a Deal.
    await request(app)
      .post(`/api/v1/visits/${firstVisit!.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(firstClient.id, "CLIENT")}`)
      .expect(200);
    await request(app)
      .post(`/api/v1/visits/${secondVisit!.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(secondClient.id, "CLIENT")}`)
      .expect(200);
    expect(await DealModel.countDocuments({ propertyId: property._id })).toBe(0);

    const body = {
      outcome: "DEAL_SUCCESSFUL",
      agreedRentAmountMinor: 100_000,
      reason: "Concurrent finalization test",
    };

    const responses = await Promise.all(
      [firstVisit!, secondVisit!].map((visit) =>
        request(app)
          .post(`/api/v1/visits/${visit.id}/outcome`)
          .set("Authorization", `Bearer ${token(finalizer.id, "ADMIN")}`)
          .send(body),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const winnerIndex = responses.findIndex((response) => response.status === 200);
    const loserResponse = responses[1 - winnerIndex]!;
    const loserVisit = winnerIndex === 0 ? secondVisit! : firstVisit!;

    // Exactly one stable, normalized loser — direct-API bypass cannot fabricate a second Deal.
    expect(loserResponse.body.error.code).toBe("PROPERTY_ALREADY_BOOKED");
    expect(loserResponse.body.error.message).toBe(
      "Sorry, this property is no longer available. Another client has already booked it.",
    );

    // Transaction rollback: the loser's visit and its booking intent are unchanged, not partially mutated.
    const loserAfter = await VisitRequestModel.findById(loserVisit._id).lean();
    expect(loserAfter?.status).toBe("VISITED");
    expect(loserAfter?.clientBookingIntentAt).toBeTruthy();

    // Exactly one active Deal, one paused/reserved Property, one financial snapshot, one audit/event set.
    expect(await DealModel.countDocuments({ propertyId: property._id })).toBe(1);
    expect(await VisitRequestModel.countDocuments({ propertyId: property._id, status: "DEAL_SUCCESSFUL" })).toBe(1);
    expect(await VisitRequestModel.countDocuments({ propertyId: property._id, status: "VISITED" })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: "DEAL_CREATED", targetType: "Deal" })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: "VISIT_OUTCOME_RECORDED", targetId: loserVisit.id })).toBe(0);

    // Reserved-public-projection parity: the property no longer appears in public search or detail.
    const publicDetail = await request(app).get(`/api/v1/properties/${property.id}`);
    expect(publicDetail.status).toBe(404);
    const publicSearch = await request(app)
      .get("/api/v1/properties?west=90.3&south=23.7&east=90.5&north=23.9")
      .expect(200);
    expect(publicSearch.body.data.properties.map((entry: { id: string }) => entry.id)).not.toContain(property.id);

    // A retry by the loser is deterministic — the same stable conflict, not a different or transient error.
    const retry = await request(app)
      .post(`/api/v1/visits/${loserVisit.id}/outcome`)
      .set("Authorization", `Bearer ${token(finalizer.id, "ADMIN")}`)
      .send(body)
      .expect(409);
    expect(retry.body.error.code).toBe("PROPERTY_ALREADY_BOOKED");
    expect(await DealModel.countDocuments({ propertyId: property._id })).toBe(1);

    // Direct-API bypass: a Client cannot call the staff-only finalization route themselves.
    const bypass = await request(app)
      .post(`/api/v1/visits/${loserVisit.id}/outcome`)
      .set("Authorization", `Bearer ${token(firstClient.id, "CLIENT")}`)
      .send(body);
    expect(bypass.status).toBe(403);
  });

  it("records Client booking intent exactly once as non-authoritative input, rejecting wrong actor and terminal states (PCR-15)", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-intent@example.com", true);
    const client = await createUser("CLIENT", "client-intent@example.com", true);
    const outsider = await createUser("CLIENT", "client-intent-outsider@example.com", true);
    const pendingProperty = await createActiveProperty(owner._id, owner._id, "Booking intent pending property");
    const property = await createActiveProperty(owner._id, owner._id, "Booking intent property");

    const pendingVisit = await VisitRequestModel.create({
      propertyId: pendingProperty._id,
      ownerUserId: owner._id,
      clientUserId: client._id,
      status: "PENDING",
      requestedAt: new Date(),
    });

    // Too early: booking intent requires the visit to have already occurred.
    const tooEarly = await request(app)
      .post(`/api/v1/visits/${pendingVisit.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(409);
    expect(tooEarly.body.error.code).toBe("VISIT_BOOKING_INTENT_LOCKED");

    const visitedVisit = await VisitRequestModel.create({
      propertyId: property._id,
      ownerUserId: owner._id,
      clientUserId: client._id,
      status: "VISITED",
      requestedAt: new Date(),
      scheduledFor: new Date(Date.now() - 7_200_000),
      dateConfirmedAt: new Date(Date.now() - 172_800_000),
      assignedAgentProfileId: (
        await AgentProfileModel.create({
          employeeCode: "AGENT-INTENT",
          displayName: "Intent Agent",
          phoneEncrypted: "encrypted-phone",
        })
      )._id,
      agentAssignedAt: new Date(Date.now() - 86_400_000),
      visitedAt: new Date(Date.now() - 3_600_000),
    });

    // The House Owner is not the requesting Client and cannot record intent on this visit.
    const wrongRole = await request(app)
      .post(`/api/v1/visits/${visitedVisit.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(403);
    expect(wrongRole.body.error.code).toBe("FORBIDDEN");

    // A different Client who is not this visit's participant cannot record intent on it.
    await request(app)
      .post(`/api/v1/visits/${visitedVisit.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(outsider.id, "CLIENT")}`)
      .expect(404);

    // The owning Client records intent — auditable input only, never a Deal or Property mutation.
    const recorded = await request(app)
      .post(`/api/v1/visits/${visitedVisit.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(200);
    expect(recorded.body.data.visit).toMatchObject({ status: "VISITED" });
    expect(recorded.body.data.visit.clientBookingIntentAt).toBeTruthy();
    const firstRecordedAt = recorded.body.data.visit.clientBookingIntentAt as string;
    expect(await DealModel.countDocuments({ propertyId: property._id })).toBe(0);
    expect((await PropertyModel.findById(property._id).lean())?.publicationPausedAt ?? null).toBeNull();
    expect(await AuditLogModel.countDocuments({ action: "VISIT_BOOKING_INTENT_RECORDED" })).toBe(1);

    // Recording intent again is an idempotent no-op — same timestamp, no duplicate audit entry.
    const again = await request(app)
      .post(`/api/v1/visits/${visitedVisit.id}/booking-intent`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(200);
    expect(again.body.data.visit.clientBookingIntentAt).toBe(firstRecordedAt);
    expect(await AuditLogModel.countDocuments({ action: "VISIT_BOOKING_INTENT_RECORDED" })).toBe(1);
  });

  it("rejects an unavailable Agent and leaves the confirmed visit unchanged", async () => {
    const owner = await createUser("HOUSE_OWNER", "owner-agent@example.com", true);
    const client = await createUser("CLIENT", "client-agent@example.com", true);
    const coordinator = await createUser("ADMIN", "coordinator-agent@example.com");
    const assigner = await createUser("ADMIN", "assigner-agent@example.com");
    await Promise.all([grant(coordinator._id, "VISIT_COORDINATION"), grant(assigner._id, "AGENT_ASSIGNMENT")]);
    const property = await createActiveProperty(owner._id, coordinator._id, "Agent validation property");
    const agent = await AgentProfileModel.create({
      employeeCode: "AGENT-INACTIVE",
      displayName: "Unavailable Agent",
      phoneEncrypted: "encrypted-phone",
      status: "INACTIVE",
      available: false,
    });
    const created = await request(app)
      .post("/api/v1/visits")
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ propertyId: property.id })
      .expect(201);
    const visitId = created.body.data.visit.id as string;

    // PCR-10: submit bilateral availability before staff confirm-date
    const { scheduledFor, revisionAfter } = await submitBilateralAvailability(visitId, client.id, owner.id);

    await request(app)
      .post(`/api/v1/visits/${created.body.data.visit.id}/confirm-date`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({ scheduledFor, expectedAvailabilityRevision: revisionAfter, reason: "Date confirmed" })
      .expect(200);
    const rejected = await request(app)
      .post(`/api/v1/visits/${created.body.data.visit.id}/assign-agent`)
      .set("Authorization", `Bearer ${token(assigner.id, "ADMIN")}`)
      .send({ agentProfileId: agent.id, reason: "Attempt unavailable Agent" })
      .expect(409);
    expect(rejected.body.error.code).toBe("AGENT_NOT_ASSIGNABLE");
    expect((await VisitRequestModel.findById(created.body.data.visit.id).lean())?.status).toBe("DATE_CONFIRMED");
  });
});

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

async function grant(adminUserId: Types.ObjectId, permission: AdminPermission) {
  return AdminPermissionGrantModel.create({
    adminUserId,
    permission,
    grantedByUserId: adminUserId,
    grantReason: "Integration test permission",
  });
}

async function createActiveProperty(
  ownerUserId: Types.ObjectId,
  reviewerUserId: Types.ObjectId,
  title = "Visit workflow property",
) {
  return PropertyModel.create({
    ownerUserId,
    title,
    description: "A complete property description for the mediated visit workflow.",
    rentAmountMinor: 100_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.4125, 23.8103] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewerUserId,
  });
}
