import { createHash, randomUUID } from "node:crypto";

import type { UserRole } from "@rental/contracts";
import type { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { app } from "../../src/app";
import { env } from "../../src/config/env";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { AuditLogModel } from "../../src/models/AuditLog";
import { CommissionLedgerModel } from "../../src/models/CommissionLedger";
import { DealModel } from "../../src/models/Deal";
import { NotificationModel } from "../../src/models/Notification";
import { PaymentModel } from "../../src/models/Payment";
import { PaymentWebhookEventModel } from "../../src/models/PaymentWebhookEvent";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const storePassword = "test-store-password";
const token = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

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

async function createReservedProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId) {
  return PropertyModel.create({
    ownerUserId,
    title: "PCR-16 payment property",
    description: "A property reserved by an active Deal awaiting rent payment.",
    rentAmountMinor: 100_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewerUserId,
    publicationPausedAt: new Date(),
  });
}

async function createAwaitingPaymentDeal(
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  propertyId: Types.ObjectId,
) {
  const agent = await AgentProfileModel.create({
    employeeCode: `AGENT-${randomUUID().slice(0, 8)}`,
    displayName: "Payment Test Agent",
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
  return DealModel.create({
    propertyId,
    ownerUserId,
    clientUserId,
    successfulVisitId: visit._id,
    status: "AWAITING_PAYMENT",
    currency: "BDT",
    agreedRentAmountMinor: 250_000,
    commissionRuleVersion: 1,
    commissionRateBps: 1_000,
    commissionAmountMinor: 25_000,
    ownerPayoutAmountMinor: 225_000,
  });
}

function signIpn(fields: Record<string, string>): Record<string, string> {
  const verifyKey = Object.keys(fields).join(",");
  const signed = [...Object.entries(fields).map(([key, value]) => `${key}=${value}`)];
  signed.push(`store_passwd=${createHash("md5").update(storePassword).digest("hex")}`);
  signed.sort();
  const verifySign = createHash("md5").update(signed.join("&")).digest("hex");
  return { ...fields, verify_key: verifyKey, verify_sign: verifySign };
}

function ipnForm(payload: Record<string, string>) {
  return new URLSearchParams(payload).toString();
}

/** Dispatches mocked SSLCommerz HTTP responses by endpoint, so one stub covers session + validation. */
function mockSslcommerz(handlers: { session?: () => unknown; validate?: () => unknown; query?: () => unknown }) {
  return vi.fn().mockImplementation(async (url: string | URL) => {
    const href = String(url);
    if (href.includes("gwprocess/v4/api.php")) {
      return new Response(
        JSON.stringify(
          handlers.session?.() ?? { status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/pay/session" },
        ),
      );
    }
    if (href.includes("merchantTransIDvalidationAPI.php")) {
      return new Response(JSON.stringify(handlers.query?.() ?? { APIConnect: "DONE", element: [] }));
    }
    if (href.includes("validationserverAPI.php")) {
      return new Response(JSON.stringify(handlers.validate?.() ?? {}));
    }
    throw new Error(`Unexpected fetch call in test: ${href}`);
  });
}

describe.sequential("SSLCommerz rent payment and commission ledger (PCR-16)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      DealModel.createIndexes(),
      PaymentModel.createIndexes(),
      PaymentWebhookEventModel.createIndexes(),
      CommissionLedgerModel.createIndexes(),
    ]);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearTestCollections();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it("reports a missing payment setting as a configuration problem without consuming any payment attempt", async () => {
    const owner = await createUser("HOUSE_OWNER", "config-owner@example.com", true);
    const client = await createUser("CLIENT", "config-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    const fetchMock = mockSslcommerz({});
    vi.stubGlobal("fetch", fetchMock);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const mutableEnv = env as { publicBackendOrigin?: string };
    const originalOrigin = mutableEnv.publicBackendOrigin;
    delete mutableEnv.publicBackendOrigin;
    try {
      // More attempts than the hourly cap allows: none may count, because none reached the gateway.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const response = await request(app)
          .post(`/api/v1/deals/${deal.id}/checkout`)
          .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
          .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
          .expect(503);
        expect(response.body.error.code).toBe("PAYMENT_NOT_CONFIGURED");
        expect(response.body.error.message).not.toMatch(/PUBLIC_BACKEND_ORIGIN|SSLCOMMERZ/);
      }
    } finally {
      if (originalOrigin !== undefined) mutableEnv.publicBackendOrigin = originalOrigin;
    }

    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(0);
    expect((await DealModel.findById(deal.id).lean())?.revision).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('"missing":["PUBLIC_BACKEND_ORIGIN"]'));
    consoleError.mockRestore();

    // Once the platform is configured the very same Client can pay: no attempt was burned.
    await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
      .expect(200);
  });

  it("completes the full Deal -> checkout -> verified IPN -> paid/contact/ledger path exactly once", async () => {
    const owner = await createUser("HOUSE_OWNER", "payment-owner@example.com", true);
    const client = await createUser("CLIENT", "payment-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);

    vi.stubGlobal("fetch", mockSslcommerz({}));

    const idempotencyKey = randomUUID();
    const visitDealStatus = async () => {
      const visits = await request(app)
        .get("/api/v1/visits/mine")
        .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
        .expect(200);
      return (visits.body.data.visits as Array<{ dealStatus: string | null }>)[0]?.dealStatus;
    };
    expect(await visitDealStatus()).toBe("AWAITING_PAYMENT");

    const checkout = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey })
      .expect(200);
    expect(checkout.body.data.redirectUrl).toBe("https://sandbox.sslcommerz.com/pay/session");
    const paymentId = checkout.body.data.paymentId as string;
    const payment = await PaymentModel.findById(paymentId).lean();
    expect(payment).toMatchObject({ status: "PENDING", amountMinor: 250_000, currency: "BDT", idempotencyKey });
    expect((await DealModel.findById(deal.id).lean())?.revision).toBe(1);

    const ipnPayload = signIpn({
      tran_id: payment!.providerTransactionId!,
      val_id: "val-001",
      amount: "2500.00",
      currency: "BDT",
      status: "VALID",
    });
    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        validate: () => ({
          APIConnect: "DONE",
          status: "VALIDATED",
          tran_id: payment!.providerTransactionId,
          val_id: "val-001",
          amount: "2500.00",
          currency: "BDT",
          risk_level: "0",
        }),
      }),
    );

    const ipnResponse = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(ipnForm(ipnPayload))
      .expect(200);
    expect(ipnResponse.body.data).toMatchObject({ accepted: true, confirmed: true });

    const confirmedPayment = await PaymentModel.findById(paymentId).lean();
    expect(confirmedPayment).toMatchObject({
      status: "CONFIRMED",
      providerTransactionId: payment!.providerTransactionId,
    });
    expect(confirmedPayment?.confirmedAt).toBeTruthy();

    const confirmedDeal = await DealModel.findById(deal.id).lean();
    expect(confirmedDeal).toMatchObject({ status: "COMPLETED" });
    expect(confirmedDeal?.completedAt).toBeTruthy();
    expect(confirmedDeal?.contactReleasedAt).toBeTruthy();

    const confirmedProperty = await PropertyModel.findById(property._id).lean();
    expect(confirmedProperty?.status).toBe("DEAL_CONFIRMED");

    // The Client is charged the whole agreed rent — there is no separate advance.
    expect(payment).toMatchObject({ amountMinor: confirmedDeal?.agreedRentAmountMinor });
    expect(confirmedDeal?.contactReleasedAt?.getTime()).toBe(confirmedDeal?.completedAt?.getTime());

    // COMPLETED must still hold the property, otherwise it could be relisted the moment it is paid.
    const reservation = await DealModel.findById(deal.id).select("+reservationActive").lean();
    expect(reservation?.reservationActive).toBe(true);
    await request(app)
      .post(`/api/v1/properties/${property.id}/relist`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ expectedAvailabilityRevision: 0 })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("PROPERTY_RESERVED"));

    // Everywhere the Client looks, the Deal now reads as completed.
    expect(await visitDealStatus()).toBe("COMPLETED");
    const ownerNotice = await NotificationModel.findOne({ recipientUserId: owner._id, type: "PAYMENT" }).lean();
    expect(ownerNotice).toMatchObject({ title: "Payment confirmed — Deal completed" });

    const ledgerEntries = await CommissionLedgerModel.find({ dealId: deal._id }).lean();
    expect(ledgerEntries).toHaveLength(1);
    expect(ledgerEntries[0]).toMatchObject({
      rentCollectedAmountMinor: 250_000,
      commissionAmountMinor: 25_000,
      ownerPayoutAmountMinor: 225_000,
      commissionRateBps: 1_000,
    });

    expect(await NotificationModel.countDocuments({ type: "PAYMENT" })).toBe(2);
    expect(await AuditLogModel.countDocuments({ action: "PAYMENT_CONFIRMED", targetId: deal.id })).toBe(1);

    // Re-sending the exact same IPN is a stable no-op: still exactly one ledger entry, no double credit.
    const duplicateIpn = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(ipnForm(ipnPayload))
      .expect(200);
    expect(duplicateIpn.body.data.confirmed).toBe(false);
    expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(1);
    expect(await NotificationModel.countDocuments({ type: "PAYMENT" })).toBe(2);
  });

  it("rejects checkout initiation by anyone other than the owning Client", async () => {
    const owner = await createUser("HOUSE_OWNER", "checkout-owner@example.com", true);
    const client = await createUser("CLIENT", "checkout-client@example.com", true);
    const outsider = await createUser("CLIENT", "checkout-outsider@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);

    const asOwner = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(owner.id, "HOUSE_OWNER")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() });
    expect(asOwner.status).toBe(403);

    const asOutsider = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(outsider.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() });
    expect(asOutsider.status).toBe(404);
  });

  it("rejects a stale expected revision, protecting the payment-vs-cancellation race", async () => {
    const owner = await createUser("HOUSE_OWNER", "race-owner@example.com", true);
    const client = await createUser("CLIENT", "race-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);

    const stale = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 5, idempotencyKey: randomUUID() });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("DEAL_NOT_PAYABLE");
    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(0);
  });

  it("enforces the three-initiations-per-hour cap without ever exceeding it", async () => {
    const owner = await createUser("HOUSE_OWNER", "cap-owner@example.com", true);
    const client = await createUser("CLIENT", "cap-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    vi.stubGlobal("fetch", mockSslcommerz({}));

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app)
        .post(`/api/v1/deals/${deal.id}/checkout`)
        .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
        .send({ expectedDealRevision: attempt, idempotencyKey: randomUUID() })
        .expect(200);
    }

    const fourth = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 3, idempotencyKey: randomUUID() });
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe("PAYMENT_INITIATION_LIMIT_REACHED");
    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(3);
  });

  it("reuses the same Payment for a repeated idempotency key without creating a duplicate", async () => {
    const owner = await createUser("HOUSE_OWNER", "idem-owner@example.com", true);
    const client = await createUser("CLIENT", "idem-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    const fetchMock = mockSslcommerz({});
    vi.stubGlobal("fetch", fetchMock);
    const idempotencyKey = randomUUID();

    const first = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey })
      .expect(200);
    const second = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey })
      .expect(200);

    expect(second.body.data.paymentId).toBe(first.body.data.paymentId);
    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not present an SSLCommerz credential rejection as a temporary outage", async () => {
    const owner = await createUser("HOUSE_OWNER", "rejected-owner@example.com", true);
    const client = await createUser("CLIENT", "rejected-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        session: () => ({ status: "FAILED", failedreason: "Store Credential Error Or Store is De-active" }),
      }),
    );
    const response = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("PAYMENT_NOT_CONFIGURED");
    expect(response.body.error.message).not.toMatch(/credential|de-active|retry shortly/i);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(
        '"event":"payment.checkout.gateway_rejected","reason":"Store Credential Error Or Store is De-active"',
      ),
    );
    consoleError.mockRestore();
  });

  it("reports any other SSLCommerz refusal as a rejection to escalate, not as a retry-shortly outage", async () => {
    const owner = await createUser("HOUSE_OWNER", "declined-owner@example.com", true);
    const client = await createUser("CLIENT", "declined-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.stubGlobal("fetch", mockSslcommerz({ session: () => ({ status: "FAILED", failedreason: "Invalid amount" }) }));
    const response = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() });

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe("PAYMENT_GATEWAY_REJECTED");
    expect(response.body.error.message).not.toMatch(/retry shortly|temporarily/i);
    consoleError.mockRestore();
  });

  it("recovers from a temporarily unavailable gateway by keeping the Payment retryable", async () => {
    const owner = await createUser("HOUSE_OWNER", "unavailable-owner@example.com", true);
    const client = await createUser("CLIENT", "unavailable-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    const idempotencyKey = randomUUID();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unreachable")));
    const failed = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey });
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe("PAYMENT_GATEWAY_UNAVAILABLE");
    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(1);

    vi.stubGlobal("fetch", mockSslcommerz({}));
    const retried = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey })
      .expect(200);
    expect(await PaymentModel.countDocuments({ dealId: deal._id })).toBe(1);
    expect(retried.body.data.paymentId).toBeTruthy();
  });

  it("rejects an invalid IPN signature and a tampered amount without mutating any state", async () => {
    const owner = await createUser("HOUSE_OWNER", "tamper-owner@example.com", true);
    const client = await createUser("CLIENT", "tamper-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    vi.stubGlobal("fetch", mockSslcommerz({}));
    const checkout = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
      .expect(200);
    const payment = await PaymentModel.findById(checkout.body.data.paymentId).lean();

    const badSignature = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(
        ipnForm({
          tran_id: payment!.providerTransactionId!,
          val_id: "val-bad",
          amount: "2500.00",
          currency: "BDT",
          status: "VALID",
          verify_key: "tran_id,val_id,amount,currency,status",
          verify_sign: "0000000000000000000000000000000",
        }),
      );
    expect(badSignature.status).toBe(401);
    expect(badSignature.body.error.code).toBe("IPN_SIGNATURE_INVALID");

    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        validate: () => ({
          APIConnect: "DONE",
          status: "VALIDATED",
          tran_id: payment!.providerTransactionId,
          val_id: "val-tampered",
          amount: "1.00",
          currency: "BDT",
          risk_level: "0",
        }),
      }),
    );
    const tamperedAmount = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(
        ipnForm(
          signIpn({
            tran_id: payment!.providerTransactionId!,
            val_id: "val-tampered",
            amount: "1.00",
            currency: "BDT",
            status: "VALID",
          }),
        ),
      );
    expect(tamperedAmount.status).toBe(400);
    expect(tamperedAmount.body.error.code).toBe("IPN_PAYMENT_MISMATCH");

    expect(await PaymentModel.findById(payment!._id).lean()).toMatchObject({ status: "PENDING" });
    expect(await DealModel.findById(deal.id).lean()).toMatchObject({ status: "AWAITING_PAYMENT" });
    expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(0);
  });

  it("flags reconciliation instead of confirming money when the Deal was cancelled before the IPN arrived", async () => {
    const owner = await createUser("HOUSE_OWNER", "cancel-race-owner@example.com", true);
    const client = await createUser("CLIENT", "cancel-race-client@example.com", true);
    const coordinator = await createUser("ADMIN", "cancel-race-coordinator@example.com");
    const { AdminPermissionGrantModel } = await import("../../src/models/AdminPermissionGrant");
    await AdminPermissionGrantModel.create({
      adminUserId: coordinator._id,
      permission: "DEAL_FINALIZATION",
      grantedByUserId: coordinator._id,
      grantReason: "PCR-16 cancellation-race test",
    });
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    vi.stubGlobal("fetch", mockSslcommerz({}));

    const checkout = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
      .expect(200);
    const payment = await PaymentModel.findById(checkout.body.data.paymentId).lean();

    await request(app)
      .post(`/api/v1/deals/${deal.id}/cancel`)
      .set("Authorization", `Bearer ${token(coordinator.id, "ADMIN")}`)
      .send({ reason: "Owner withdrew the listing before payment completed." })
      .expect(200);

    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        validate: () => ({
          APIConnect: "DONE",
          status: "VALIDATED",
          tran_id: payment!.providerTransactionId,
          val_id: "val-cancelled",
          amount: "2500.00",
          currency: "BDT",
          risk_level: "0",
        }),
      }),
    );
    const ipnResponse = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(
        ipnForm(
          signIpn({
            tran_id: payment!.providerTransactionId!,
            val_id: "val-cancelled",
            amount: "2500.00",
            currency: "BDT",
            status: "VALID",
          }),
        ),
      )
      .expect(200);
    expect(ipnResponse.body.data.confirmed).toBe(false);

    const afterIpn = await PaymentModel.findById(payment!._id).lean();
    expect(afterIpn?.status).toBe("PENDING");
    expect(afterIpn?.reconciliationAlerts).toHaveLength(1);
    expect(afterIpn?.reconciliationAlerts[0]).toMatchObject({ code: "DEAL_NOT_PAYABLE_AT_IPN" });
    expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(0);
    expect((await PropertyModel.findById(property._id).lean())?.status).toBe("ACTIVE");
  });

  it("never completes a Deal from a valid payment that is not for the whole agreed rent", async () => {
    const owner = await createUser("HOUSE_OWNER", "partial-owner@example.com", true);
    const client = await createUser("CLIENT", "partial-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id); // agreed rent BDT 2,500.00
    // A payment session priced before rent-only pricing existed (a partial amount the gateway would happily accept).
    const stalePayment = await PaymentModel.create({
      dealId: deal._id,
      payerUserId: client._id,
      provider: "SSLCOMMERZ",
      idempotencyKey: randomUUID(),
      providerTransactionId: "txn_legacy_partial",
      status: "PENDING",
      amountMinor: 100_000,
      currency: "BDT",
    });
    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        validate: () => ({
          APIConnect: "DONE",
          status: "VALIDATED",
          tran_id: "txn_legacy_partial",
          val_id: "val-partial",
          amount: "1000.00",
          currency: "BDT",
          risk_level: "0",
        }),
      }),
    );

    const ipnResponse = await request(app)
      .post("/api/v1/webhooks/payments/ipn")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(
        ipnForm(
          signIpn({
            tran_id: "txn_legacy_partial",
            val_id: "val-partial",
            amount: "1000.00",
            currency: "BDT",
            status: "VALID",
          }),
        ),
      )
      .expect(200);

    expect(ipnResponse.body.data.confirmed).toBe(false);
    expect((await DealModel.findById(deal.id).lean())?.status).toBe("AWAITING_PAYMENT");
    const afterIpn = await PaymentModel.findById(stalePayment._id).lean();
    expect(afterIpn?.status).toBe("PENDING");
    expect(afterIpn?.reconciliationAlerts[0]).toMatchObject({ code: "PAYMENT_AMOUNT_NOT_AGREED_RENT" });
    expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(0);
    expect((await PropertyModel.findById(property._id).lean())?.status).toBe("ACTIVE");
  });

  it("concurrently delivered duplicate IPNs still produce exactly one confirmation and one ledger entry", async () => {
    const owner = await createUser("HOUSE_OWNER", "concurrent-owner@example.com", true);
    const client = await createUser("CLIENT", "concurrent-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
    vi.stubGlobal("fetch", mockSslcommerz({}));
    const checkout = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
      .expect(200);
    const payment = await PaymentModel.findById(checkout.body.data.paymentId).lean();

    vi.stubGlobal(
      "fetch",
      mockSslcommerz({
        validate: () => ({
          APIConnect: "DONE",
          status: "VALIDATED",
          tran_id: payment!.providerTransactionId,
          val_id: "val-concurrent",
          amount: "2500.00",
          currency: "BDT",
          risk_level: "0",
        }),
      }),
    );
    const body = ipnForm(
      signIpn({
        tran_id: payment!.providerTransactionId!,
        val_id: "val-concurrent",
        amount: "2500.00",
        currency: "BDT",
        status: "VALID",
      }),
    );

    const responses = await Promise.all(
      Array.from({ length: 2 }, () =>
        request(app)
          .post("/api/v1/webhooks/payments/ipn")
          .set("Content-Type", "application/x-www-form-urlencoded")
          .send(body),
      ),
    );

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(responses.map((response) => response.body.data.confirmed).sort()).toEqual([false, true]);
    expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(1);
    expect(await PaymentModel.findById(payment!._id).lean()).toMatchObject({ status: "CONFIRMED" });
  });

  it("relays informational success/fail/cancel redirects to the frontend without trusting posted data", async () => {
    const response = await request(app)
      .post("/api/v1/webhooks/payments/success")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send("tran_id=txn_redirect_test&amount=999999.99")
      .expect(303);

    const location = new URL(response.headers.location!);
    expect(location.pathname).toBe("/payments/result");
    expect(location.searchParams.get("status")).toBe("success");
    expect(location.searchParams.get("tran_id")).toBe("txn_redirect_test");
    expect(location.searchParams.has("amount")).toBe(false);
  });

  describe("gateway payment check (IPN cannot reach a local server)", () => {
    async function startCheckout(clientId: string, dealId: string) {
      const checkout = await request(app)
        .post(`/api/v1/deals/${dealId}/checkout`)
        .set("Authorization", `Bearer ${token(clientId, "CLIENT")}`)
        .send({ expectedDealRevision: 0, idempotencyKey: randomUUID() })
        .expect(200);
      return (await PaymentModel.findById(checkout.body.data.paymentId).lean())!;
    }
    const verify = (clientId: string, dealId: string) =>
      request(app)
        .post(`/api/v1/deals/${dealId}/verify-payment`)
        .set("Authorization", `Bearer ${token(clientId, "CLIENT")}`);

    it("completes a paid Deal once from the gateway's own record, and never twice", async () => {
      const owner = await createUser("HOUSE_OWNER", "verify-owner@example.com", true);
      const client = await createUser("CLIENT", "verify-client@example.com", true);
      const property = await createReservedProperty(owner._id, owner._id);
      const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
      vi.stubGlobal("fetch", mockSslcommerz({}));
      const payment = await startCheckout(client.id, deal.id);

      // Nothing paid yet: the Deal stays awaiting payment.
      const unpaid = await verify(client.id, deal.id).expect(200);
      expect(unpaid.body.data).toMatchObject({ confirmed: false, dealStatus: "AWAITING_PAYMENT" });

      vi.stubGlobal(
        "fetch",
        mockSslcommerz({
          query: () => ({
            APIConnect: "DONE",
            element: [
              {
                status: "VALID",
                tran_id: payment.providerTransactionId,
                val_id: "val-query-1",
                amount: "2500.00",
                currency: "BDT",
                risk_level: "0",
              },
            ],
          }),
        }),
      );
      const paid = await verify(client.id, deal.id).expect(200);
      expect(paid.body.data).toMatchObject({ confirmed: true, dealStatus: "COMPLETED" });
      expect(await DealModel.findById(deal.id).lean()).toMatchObject({ status: "COMPLETED" });
      expect(await PaymentModel.findById(payment._id).lean()).toMatchObject({ status: "CONFIRMED" });
      expect((await PropertyModel.findById(property._id).lean())?.status).toBe("DEAL_CONFIRMED");
      expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(1);
      expect(await NotificationModel.countDocuments({ type: "PAYMENT" })).toBe(2);

      const again = await verify(client.id, deal.id).expect(200);
      expect(again.body.data).toMatchObject({ confirmed: true, dealStatus: "COMPLETED" });
      expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(1);
      expect(await NotificationModel.countDocuments({ type: "PAYMENT" })).toBe(2);
    });

    it("is idempotent with a later IPN for the same validation id", async () => {
      const owner = await createUser("HOUSE_OWNER", "verify-ipn-owner@example.com", true);
      const client = await createUser("CLIENT", "verify-ipn-client@example.com", true);
      const property = await createReservedProperty(owner._id, owner._id);
      const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
      vi.stubGlobal("fetch", mockSslcommerz({}));
      const payment = await startCheckout(client.id, deal.id);
      const validated = {
        APIConnect: "DONE",
        status: "VALIDATED",
        tran_id: payment.providerTransactionId,
        val_id: "val-query-2",
        amount: "2500.00",
        currency: "BDT",
        risk_level: "0",
      };
      vi.stubGlobal(
        "fetch",
        mockSslcommerz({
          validate: () => validated,
          query: () => ({ APIConnect: "DONE", element: [{ ...validated, status: "VALID" }] }),
        }),
      );
      await verify(client.id, deal.id).expect(200);
      const ipn = await request(app)
        .post("/api/v1/webhooks/payments/ipn")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send(
          ipnForm(
            signIpn({
              tran_id: payment.providerTransactionId!,
              val_id: "val-query-2",
              amount: "2500.00",
              currency: "BDT",
              status: "VALID",
            }),
          ),
        )
        .expect(200);
      expect(ipn.body.data.confirmed).toBe(false);
      expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(1);
    });

    it("refuses to complete a Deal when the gateway amount differs from the payment", async () => {
      const owner = await createUser("HOUSE_OWNER", "verify-bad-owner@example.com", true);
      const client = await createUser("CLIENT", "verify-bad-client@example.com", true);
      const property = await createReservedProperty(owner._id, owner._id);
      const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
      vi.stubGlobal("fetch", mockSslcommerz({}));
      const payment = await startCheckout(client.id, deal.id);
      vi.stubGlobal(
        "fetch",
        mockSslcommerz({
          query: () => ({
            APIConnect: "DONE",
            element: [
              {
                status: "VALID",
                tran_id: payment.providerTransactionId,
                val_id: "val-query-3",
                amount: "1.00",
                currency: "BDT",
                risk_level: "0",
              },
            ],
          }),
        }),
      );
      const result = await verify(client.id, deal.id).expect(200);
      expect(result.body.data).toMatchObject({
        confirmed: false,
        dealStatus: "AWAITING_PAYMENT",
        providerStatus: "MISMATCH",
      });
      expect(await DealModel.findById(deal.id).lean()).toMatchObject({ status: "AWAITING_PAYMENT" });
      expect(await CommissionLedgerModel.countDocuments({ dealId: deal._id })).toBe(0);
    });

    it("only lets the owning Client check, and reports a gateway outage honestly", async () => {
      const owner = await createUser("HOUSE_OWNER", "verify-who-owner@example.com", true);
      const client = await createUser("CLIENT", "verify-who-client@example.com", true);
      const stranger = await createUser("CLIENT", "verify-who-stranger@example.com", true);
      const property = await createReservedProperty(owner._id, owner._id);
      const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);
      vi.stubGlobal("fetch", mockSslcommerz({}));
      await startCheckout(client.id, deal.id);

      await verify(owner.id, deal.id).expect(403);
      await verify(stranger.id, deal.id).expect(404);

      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
      const outage = await verify(client.id, deal.id).expect(502);
      expect(outage.body.error.code).toBe("PAYMENT_VALIDATION_UNAVAILABLE");
      expect(await DealModel.findById(deal.id).lean()).toMatchObject({ status: "AWAITING_PAYMENT" });
    });
  });

  it("rejects an idempotency key shorter than the policy minimum", async () => {
    const owner = await createUser("HOUSE_OWNER", "validation-owner@example.com", true);
    const client = await createUser("CLIENT", "validation-client@example.com", true);
    const property = await createReservedProperty(owner._id, owner._id);
    const deal = await createAwaitingPaymentDeal(owner._id, client._id, property._id);

    const response = await request(app)
      .post(`/api/v1/deals/${deal.id}/checkout`)
      .set("Authorization", `Bearer ${token(client.id, "CLIENT")}`)
      .send({ expectedDealRevision: 0, idempotencyKey: "too-short" });
    expect(response.status).toBe(400);
  });
});
