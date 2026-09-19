import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createOperationalIndexes, verifyOperationalIndexes } from "../../src/persistence/index-verifier";
import {
  appendAuditLog,
  appendCommissionLedger,
  appendPaymentWebhookEvent,
  createAgent,
  createDeal,
  createNotification,
  createPayment,
  createPlatformControl,
  createProperty,
  createSession,
  createSupportCase,
  createSystemSetting,
  createUser,
  createVerificationCase,
  createVisitRequest,
  findDealForParticipant,
  findOwnedPropertyById,
  findPublicPropertiesInBounds,
  findSupportCaseForParticipant,
  findUserByEmail,
  findUserWithPasswordByEmail,
  findVerificationCaseWithPrivateDocuments,
  findVisitForParticipant,
  grantAdminPermission,
  listAssignableAgents,
  listVerificationCasesForApplicant,
} from "../../src/repositories/index";
import { withTransaction } from "../../src/utils/transactions";
import {
  agentInput,
  commissionLedgerInput,
  dealInput,
  factoryId,
  notificationInput,
  paymentInput,
  permissionGrantInput,
  propertyInput,
  sessionInput,
  settingInput,
  supportCaseInput,
  userInput,
  verificationCaseInput,
  visitInput,
  webhookEventInput,
} from "../factories/persistence.factories";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";
import { AuditLogModel } from "../../src/models/AuditLog";
import { CommissionLedgerModel } from "../../src/models/CommissionLedger";
import { NotificationModel } from "../../src/models/Notification";
import { PropertyModel } from "../../src/models/Property";
import { RateLimitBucketModel } from "../../src/models/RateLimitBucket";
import { SessionModel } from "../../src/models/Session";
import { UserModel } from "../../src/models/User";

describe.sequential("transactional persistence", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await createOperationalIndexes();
  }, 120_000);

  afterEach(async () => {
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("creates and verifies every required physical index", async () => {
    await expect(verifyOperationalIndexes()).resolves.toEqual([]);

    await UserModel.collection.dropIndex("idx_users_role_status");
    await expect(verifyOperationalIndexes()).resolves.toContainEqual({
      model: "User",
      index: "idx_users_role_status",
      reason: "Index is missing.",
    });

    await UserModel.createIndexes();
    await expect(verifyOperationalIndexes()).resolves.toEqual([]);
  });

  it("enforces singleton and every operational unique constraint", async () => {
    const superAdmin = await createUser(userInput({ role: "SUPER_ADMIN" }));
    const admin = await createUser(userInput({ role: "ADMIN" }));
    const owner = await createUser(userInput({ role: "HOUSE_OWNER" }));
    const client = await createUser(userInput({ role: "CLIENT" }));

    await expect(createUser(userInput({ email: owner.email }))).rejects.toMatchObject({ code: 11_000 });

    const session = sessionInput(client._id);
    await createSession(session);
    await expect(createSession(session)).rejects.toMatchObject({ code: 11_000 });

    await createPlatformControl(superAdmin._id, new Date());
    await expect(createPlatformControl(superAdmin._id, new Date())).rejects.toMatchObject({ code: 11_000 });

    const grant = permissionGrantInput(admin._id, superAdmin._id);
    await grantAdminPermission(grant);
    await expect(grantAdminPermission(grant)).rejects.toMatchObject({ code: 11_000 });

    const verification = verificationCaseInput(client._id);
    await createVerificationCase(verification);
    await expect(createVerificationCase(verification)).rejects.toMatchObject({ code: 11_000 });

    const agent = agentInput({ employeeCode: "AGENT-UNIQUE" });
    await createAgent(agent);
    await expect(createAgent(agent)).rejects.toMatchObject({ code: 11_000 });

    const propertyId = factoryId();
    const visitId = factoryId();
    const firstDeal = await createDeal(dealInput(propertyId, owner._id, client._id, visitId));
    await expect(createDeal(dealInput(factoryId(), owner._id, client._id, visitId))).rejects.toMatchObject({
      code: 11_000,
    });
    await expect(createDeal(dealInput(propertyId, owner._id, client._id, factoryId()))).rejects.toMatchObject({
      code: 11_000,
    });

    const firstPayment = await createPayment(
      paymentInput(firstDeal._id, client._id, {
        idempotencyKey: "payment-unique",
        providerTransactionId: "transaction-unique",
      }),
    );
    await expect(
      createPayment(
        paymentInput(firstDeal._id, client._id, {
          idempotencyKey: "payment-unique",
          providerTransactionId: "transaction-other",
        }),
      ),
    ).rejects.toMatchObject({ code: 11_000 });
    await expect(
      createPayment(
        paymentInput(firstDeal._id, client._id, {
          idempotencyKey: "payment-other",
          providerTransactionId: "transaction-unique",
        }),
      ),
    ).rejects.toMatchObject({ code: 11_000 });

    const webhook = webhookEventInput({ providerEventId: "event-unique" });
    await appendPaymentWebhookEvent(webhook);
    await expect(appendPaymentWebhookEvent(webhook)).rejects.toMatchObject({ code: 11_000 });

    const ledger = commissionLedgerInput(firstDeal._id, firstPayment._id, propertyId, owner._id, client._id);
    await appendCommissionLedger(ledger);
    await expect(appendCommissionLedger({ ...ledger, paymentId: factoryId() })).rejects.toMatchObject({ code: 11_000 });
    await expect(appendCommissionLedger({ ...ledger, dealId: factoryId() })).rejects.toMatchObject({ code: 11_000 });

    await createSystemSetting(settingInput(superAdmin._id));
    await expect(createSystemSetting(settingInput(superAdmin._id, { isCurrent: false }))).rejects.toMatchObject({
      code: 11_000,
    });
    await expect(createSystemSetting(settingInput(superAdmin._id, { version: 2 }))).rejects.toMatchObject({
      code: 11_000,
    });

    const rateLimitWindowStart = new Date();
    const rateLimit = {
      hashedKey: "hashed-key",
      action: "login",
      windowStart: rateLimitWindowStart,
      expiresAt: new Date(rateLimitWindowStart.getTime() + 900_000),
    };
    await RateLimitBucketModel.create(rateLimit);
    await expect(RateLimitBucketModel.create(rateLimit)).rejects.toMatchObject({ code: 11_000 });
  });

  it("keeps private fields excluded while allowing explicit protected reads", async () => {
    const client = await createUser(userInput({ role: "CLIENT" }));
    const verification = await createVerificationCase(verificationCaseInput(client._id));
    await createAgent(agentInput());

    const publicUser = await findUserByEmail(client.email);
    const authenticationUser = await findUserWithPasswordByEmail(client.email);
    const publicCases = await listVerificationCasesForApplicant(client._id);
    const privateCase = await findVerificationCaseWithPrivateDocuments(verification._id, client._id);
    const assignableAgents = await listAssignableAgents();

    expect(publicUser).not.toHaveProperty("passwordHash");
    expect(authenticationUser?.passwordHash).toBe(client.passwordHash);
    expect(publicCases[0]).not.toHaveProperty("documentUploadIds");
    expect(privateCase?.documentUploadIds).toHaveLength(1);
    expect(assignableAgents[0]).not.toHaveProperty("phoneEncrypted");
    expect(assignableAgents[0]).not.toHaveProperty("email");
  });

  it("uses longitude-latitude order and isolates Owner public-property queries", async () => {
    const owner = await createUser(userInput({ role: "HOUSE_OWNER" }));
    const otherOwner = await createUser(userInput({ role: "HOUSE_OWNER" }));
    const reviewerId = factoryId();
    const property = new PropertyModel({
      ...propertyInput(owner._id),
      status: "ACTIVE",
      termsAcceptedAt: new Date(),
      reviewedAt: new Date(),
      reviewedByUserId: reviewerId,
    });
    await property.save();
    await createProperty(
      propertyInput(owner._id, {
        location: { type: "Point", coordinates: [91.7832, 22.3569] },
      }),
    );

    await expect(findOwnedPropertyById(property._id, owner._id)).resolves.toBeTruthy();
    await expect(findOwnedPropertyById(property._id, otherOwner._id)).resolves.toBeNull();

    const results = await findPublicPropertiesInBounds({
      bounds: { west: 90, south: 23, east: 91, north: 24 },
    });
    expect(results).toHaveLength(1);
    expect(results[0]?.location.coordinates).toEqual([90.4125, 23.8103]);
  });

  it("isolates visits, Deals, and support cases to their participants", async () => {
    const ownerId = factoryId();
    const clientId = factoryId();
    const outsiderId = factoryId();
    const propertyId = factoryId();
    const visit = await createVisitRequest(visitInput(propertyId, ownerId, clientId));
    const deal = await createDeal(dealInput(propertyId, ownerId, clientId, factoryId()));
    const supportCase = await createSupportCase(supportCaseInput(clientId, { relatedUserIds: [ownerId] }));

    await expect(findVisitForParticipant(visit._id, { userId: ownerId, role: "HOUSE_OWNER" })).resolves.toBeTruthy();
    await expect(findVisitForParticipant(visit._id, { userId: outsiderId, role: "CLIENT" })).resolves.toBeNull();
    await expect(findDealForParticipant(deal._id, { userId: clientId, role: "CLIENT" })).resolves.toBeTruthy();
    await expect(findDealForParticipant(deal._id, { userId: outsiderId, role: "HOUSE_OWNER" })).resolves.toBeNull();
    await expect(findSupportCaseForParticipant(supportCase._id, ownerId)).resolves.toBeTruthy();
    await expect(findSupportCaseForParticipant(supportCase._id, outsiderId)).resolves.toBeNull();
  });

  it("commits coupled writes in one replica-set transaction", async () => {
    const email = `transaction-${randomUUID()}@example.com`;

    await withTransaction(async (session) => {
      const user = await createUser(userInput({ email }), { session });
      await createNotification(notificationInput(user._id), { session });
    });

    await expect(UserModel.countDocuments({ email })).resolves.toBe(1);
    await expect(NotificationModel.countDocuments()).resolves.toBe(1);
  });

  it("rolls back every coupled write after a transaction failure", async () => {
    const email = `rollback-${randomUUID()}@example.com`;

    await expect(
      withTransaction(async (session) => {
        const user = await createUser(userInput({ email }), { session });
        await createNotification(notificationInput(user._id), { session });
        throw new Error("Force transaction rollback");
      }),
    ).rejects.toThrow("Force transaction rollback");

    await expect(UserModel.countDocuments({ email })).resolves.toBe(0);
    await expect(NotificationModel.countDocuments()).resolves.toBe(0);
  });

  it("prevents mutation or deletion of audit and commission history", async () => {
    const actorUserId = factoryId();
    const audit = await appendAuditLog({
      actorUserId,
      actorRole: "SUPER_ADMIN",
      action: "ADMIN_PERMISSION_GRANTED",
      targetType: "AdminPermissionGrant",
      targetId: factoryId().toString(),
      requestId: randomUUID(),
      ipHash: "hashed-ip",
      userAgentSummary: "Vitest",
      reason: "Required for persistence testing",
    });
    const ledger = await appendCommissionLedger(
      commissionLedgerInput(factoryId(), factoryId(), factoryId(), factoryId(), factoryId()),
    );

    await expect(AuditLogModel.updateOne({ _id: audit._id }, { $set: { reason: "Changed" } })).rejects.toThrow(
      "append-only",
    );
    await expect(AuditLogModel.deleteOne({ _id: audit._id })).rejects.toThrow("append-only");
    await expect(
      CommissionLedgerModel.updateOne({ _id: ledger._id }, { $set: { commissionAmountMinor: 0 } }),
    ).rejects.toThrow("append-only");
    await expect(CommissionLedgerModel.deleteOne({ _id: ledger._id })).rejects.toThrow("append-only");

    await expect(AuditLogModel.countDocuments()).resolves.toBe(1);
    await expect(CommissionLedgerModel.countDocuments()).resolves.toBe(1);
  });

  it("stores TTL and geospatial index definitions with exact options", () => {
    const sessionTtl = SessionModel.schema.indexes().find(([, options]) => options.name === "ttl_sessions_expires_at");
    const rateLimitTtl = RateLimitBucketModel.schema
      .indexes()
      .find(([, options]) => options.name === "ttl_rate_limits_expires_at");
    const location = PropertyModel.schema.indexes().find(([, options]) => options.name === "geo_properties_location");

    expect(sessionTtl?.[1].expireAfterSeconds).toBe(0);
    expect(rateLimitTtl?.[1].expireAfterSeconds).toBe(0);
    expect(location?.[0]).toEqual({ location: "2dsphere" });
  });
});
