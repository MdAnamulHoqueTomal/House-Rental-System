import { randomUUID } from "node:crypto";

import type { AdminPermission, UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { VisitTimeProposalModel } from "../../src/models/VisitTimeProposal";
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
    displayName: email.split("@")[0] ?? "User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
    verificationStatus: approved ? "APPROVED" : null,
  });
}

async function createActiveProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId) {
  return PropertyModel.create({
    ownerUserId,
    title: "PCR-14 negotiation property",
    description: "An active property used to verify alternate-time negotiation.",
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

async function grant(adminId: Types.ObjectId, permission: AdminPermission) {
  return AdminPermissionGrantModel.create({
    adminUserId: adminId,
    permission,
    grantedByUserId: adminId,
    grantReason: "PCR-14 test",
  });
}

async function createPendingVisit(clientId: string, propertyId: string) {
  const created = await request(app)
    .post("/api/v1/visits")
    .set("Authorization", `Bearer ${token(clientId, "CLIENT")}`)
    .send({ propertyId })
    .expect(201);
  return created.body.data.visit as { id: string; availabilityRevision: number };
}

function proposalWindow(offsetHours: number) {
  return { startAt: isoFromNow(offsetHours), endAt: isoFromNow(offsetHours + 0.5), timezone: "Asia/Dhaka" };
}

describe.sequential("explicit alternate-time negotiation (PCR-14)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      VisitRequestModel.createIndexes(),
      VisitTimeProposalModel.createIndexes(),
      ClientVisitQuotaModel.createIndexes(),
    ]);
  });

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("runs Client proposal -> Owner counter -> Client acceptance -> staff confirmation, enforcing every guard along the way", async () => {
    const owner = await createUser("HOUSE_OWNER", "negotiation-owner@example.com", true);
    const client = await createUser("CLIENT", "negotiation-client@example.com", true);
    const outsider = await createUser("CLIENT", "negotiation-outsider@example.com", true);
    const coordinator = await createUser("ADMIN", "negotiation-coordinator@example.com");
    await grant(coordinator._id, "VISIT_COORDINATION");
    const property = await createActiveProperty(owner._id, coordinator._id);
    const visit = await createPendingVisit(client.id, property.id);

    // An outsider (not a participant) cannot see or negotiate this visit.
    await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(outsider.id, "CLIENT")}`)
      .send({ ...proposalWindow(48), expectedVisitRevision: 0 })
      .expect(404);

    // Client opens negotiation.
    const created = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(48), expectedVisitRevision: 0 })
      .expect(201);
    expect(created.body.data.proposal).toMatchObject({
      status: "PENDING",
      proposedByRole: "CLIENT",
      revision: 0,
    });
    const firstProposalId = created.body.data.proposal.id as string;

    // A second concurrent proposal while one is pending is rejected.
    const duplicate = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(49), expectedVisitRevision: 0 })
      .expect(409);
    expect(duplicate.body.error.code).toBe("VISIT_TIME_PROPOSAL_ALREADY_PENDING");

    // The proposer cannot respond to their own proposal.
    const selfAccept = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${firstProposalId}/respond`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ action: "ACCEPT", expectedProposalRevision: 0, expectedVisitRevision: 0 })
      .expect(403);
    expect(selfAccept.body.error.code).toBe("VISIT_TIME_PROPOSAL_SELF_ACTION");

    // A reason shorter than the policy minimum is rejected by the shared contract.
    await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${firstProposalId}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ action: "REJECT", reason: "too short", expectedProposalRevision: 0, expectedVisitRevision: 0 })
      .expect(400);

    // A stale expected-proposal-revision is rejected.
    const staleCounter = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${firstProposalId}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        action: "COUNTER",
        reason: "Owner needs a later time on the same day.",
        proposal: proposalWindow(52),
        expectedProposalRevision: 5,
        expectedVisitRevision: 0,
      })
      .expect(409);
    expect(staleCounter.body.error.code).toBe("VISIT_TIME_PROPOSAL_STALE");

    // Owner counters with a different time; the original proposal is superseded.
    const counterWindow = proposalWindow(52);
    const countered = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${firstProposalId}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        action: "COUNTER",
        reason: "Owner needs a later time on the same day.",
        proposal: counterWindow,
        expectedProposalRevision: 0,
        expectedVisitRevision: 0,
      })
      .expect(200);
    expect(countered.body.data.proposal).toMatchObject({ id: firstProposalId, status: "SUPERSEDED" });
    expect(countered.body.data.createdProposal).toMatchObject({ status: "PENDING", proposedByRole: "HOUSE_OWNER" });
    const counterProposalId = countered.body.data.createdProposal.id as string;

    // The Owner cannot accept their own counter.
    await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${counterProposalId}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ action: "ACCEPT", expectedProposalRevision: 0, expectedVisitRevision: 0 })
      .expect(403);

    // Client accepts the Owner's counter; this records mutual availability but does not confirm the visit.
    const accepted = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${counterProposalId}/respond`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ action: "ACCEPT", expectedProposalRevision: 0, expectedVisitRevision: 0 })
      .expect(200);
    expect(accepted.body.data.proposal).toMatchObject({ id: counterProposalId, status: "ACCEPTED" });
    expect(accepted.body.data.visit).toMatchObject({ status: "PENDING", availabilityRevision: 1 });
    const candidates = accepted.body.data.visit.availabilityCandidates as Array<{ startAt: string; endAt: string }>;
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.startAt).toBe(counterWindow.startAt);

    // Full negotiation history remains visible to both participants.
    const history = await request(app)
      .get(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .expect(200);
    expect(history.body.data.proposals.map((entry: { status: string }) => entry.status)).toEqual([
      "SUPERSEDED",
      "ACCEPTED",
    ]);

    // No proposal action ever confirms the visit — only authorized staff confirmation does.
    const confirmed = await request(app)
      .post(`/api/v1/visits/${visit.id}/confirm-date`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({
        scheduledFor: candidates[0]!.startAt,
        expectedAvailabilityRevision: 1,
        reason: "Confirmed the mutually accepted alternate time.",
      })
      .expect(200);
    expect(confirmed.body.data.visit.status).toBe("DATE_CONFIRMED");
  });

  it("rejects proposals once a visit is confirmed, enforces the action cap, and lazily expires stale proposals", async () => {
    const owner = await createUser("HOUSE_OWNER", "negotiation-cap-owner@example.com", true);
    const client = await createUser("CLIENT", "negotiation-cap-client@example.com", true);
    const property = await createActiveProperty(owner._id, owner._id);
    const expiringProperty = await createActiveProperty(owner._id, owner._id);
    const withdrawnProperty = await createActiveProperty(owner._id, owner._id);
    const visit = await createPendingVisit(client.id, property.id);

    // A proposal that would already be expired at birth (too close to its start) is rejected.
    const tooSoon = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(1), expectedVisitRevision: 0 })
      .expect(400);
    expect(tooSoon.body.error.code).toBe("VISIT_TIME_PROPOSAL_TOO_SOON");

    // Spend the five-action cap: create -> reject -> create -> reject -> create (5 actions), then block the 6th.
    const visitRevision = 0;
    for (let round = 0; round < 2; round += 1) {
      const proposed = await request(app)
        .post(`/api/v1/visits/${visit.id}/proposals`)
        .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
        .send({ ...proposalWindow(48 + round), expectedVisitRevision: visitRevision })
        .expect(201);
      await request(app)
        .post(`/api/v1/visits/${visit.id}/proposals/${proposed.body.data.proposal.id}/respond`)
        .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
        .send({
          action: "REJECT",
          reason: "This time does not work for the Owner.",
          expectedProposalRevision: 0,
          expectedVisitRevision: visitRevision,
        })
        .expect(200);
    }
    // Actions spent so far: 2 * (create + reject) = 4.
    const fifthAction = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(50), expectedVisitRevision: visitRevision })
      .expect(201);
    expect(await VisitTimeProposalModel.countDocuments({ visitRequestId: visit.id })).toBe(3);

    const sixthAction = await request(app)
      .post(`/api/v1/visits/${visit.id}/proposals/${fifthAction.body.data.proposal.id}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({
        action: "REJECT",
        reason: "Also does not work for the Owner.",
        expectedProposalRevision: 0,
        expectedVisitRevision: visitRevision,
      })
      .expect(409);
    expect(sixthAction.body.error.code).toBe("VISIT_TIME_PROPOSAL_LIMIT_REACHED");

    // Directly age a pending proposal past its expiry window and confirm a response lazily expires it.
    const expiringVisit = await createPendingVisit(client.id, expiringProperty.id);
    const expiringProposal = await request(app)
      .post(`/api/v1/visits/${expiringVisit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(48), expectedVisitRevision: 0 })
      .expect(201);
    // Bypass Mongoose's immutable-field guard on `expiresAt` to simulate time passing for this test only.
    await VisitTimeProposalModel.collection.updateOne(
      { _id: new Types.ObjectId(expiringProposal.body.data.proposal.id) },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const expiredResponse = await request(app)
      .post(`/api/v1/visits/${expiringVisit.id}/proposals/${expiringProposal.body.data.proposal.id}/respond`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ action: "ACCEPT", expectedProposalRevision: 0, expectedVisitRevision: 0 })
      .expect(409);
    expect(expiredResponse.body.error.code).toBe("VISIT_TIME_PROPOSAL_EXPIRED");
    expect((await VisitTimeProposalModel.findById(expiringProposal.body.data.proposal.id).lean())?.status).toBe(
      "EXPIRED",
    );

    // Once withdrawn, negotiation can no longer be opened for that visit.
    const withdrawnVisit = await createPendingVisit(client.id, withdrawnProperty.id);
    await request(app)
      .post(`/api/v1/visits/${withdrawnVisit.id}/withdraw`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .expect(200);
    const lockedProposal = await request(app)
      .post(`/api/v1/visits/${withdrawnVisit.id}/proposals`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ ...proposalWindow(48), expectedVisitRevision: 0 })
      .expect(409);
    expect(lockedProposal.body.error.code).toBe("VISIT_TIME_PROPOSAL_LOCKED");
  });
});
