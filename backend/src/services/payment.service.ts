import { PLATFORM_POLICY, type PaymentInitiationDto, type UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import { env } from "../config/env.js";
import { createSslcommerzSession } from "../providers/sslcommerz.provider.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { claimDealForPaymentInitiation, findDealForParticipant } from "../repositories/deal.repository.js";
import {
  countPaymentInitiationsForDealSince,
  createPayment,
  findPaymentByIdempotencyKey,
} from "../repositories/payment.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import { generateOpaqueToken, hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";

interface PaymentActor {
  id: string;
  role: UserRole;
}

interface PaymentActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

/**
 * Initiates or idempotently resumes SSLCommerz checkout for the authenticated Client's own
 * AWAITING_PAYMENT Deal. All amount, currency, and identity fields come from trusted Deal/User
 * data — the browser supplies no financial authority, only an optimistic revision and a key.
 */
export async function initiateDealCheckout(
  actor: PaymentActor,
  dealId: string,
  input: PaymentInitiationDto,
  meta: PaymentActionMeta,
) {
  if (actor.role !== "CLIENT") throw new HttpError(403, "FORBIDDEN", "Only Clients can pay a Deal's rent.");
  // Fail before any write: a platform that cannot reach the gateway must not use up the Client's hourly attempts.
  const backendOrigin = requireCheckoutConfiguration();
  const id = objectId(dealId);
  const clientUserId = objectId(actor.id);

  const existing = await findPaymentByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (!existing.dealId.equals(id) || !existing.payerUserId.equals(clientUserId)) {
      throw new HttpError(
        409,
        "PAYMENT_IDEMPOTENCY_KEY_REUSED",
        "This idempotency key was already used for a different payment.",
      );
    }
    if (existing.status === "CONFIRMED") {
      throw new HttpError(409, "DEAL_ALREADY_PAID", "This Deal's rent payment has already been confirmed.");
    }
    if (existing.status !== "PENDING") {
      throw new HttpError(409, "PAYMENT_NOT_RETRYABLE", "This payment attempt can no longer be retried.");
    }
    const deal = await findDealForParticipant(id, { userId: clientUserId, role: "CLIENT" });
    if (!deal || deal.status !== "AWAITING_PAYMENT") throw dealNotPayable();
    const client = await requireClient(clientUserId);
    const gatewaySession = await requestCheckoutSession(
      backendOrigin,
      existing.providerTransactionId!,
      existing.amountMinor,
      existing.currency,
      client,
    );
    return {
      paymentId: String(existing._id),
      redirectUrl: gatewaySession,
      expiresAt: checkoutExpiry(existing.createdAt),
    };
  }

  const deal = await findDealForParticipant(id, { userId: clientUserId, role: "CLIENT" });
  if (!deal) throw new HttpError(404, "NOT_FOUND", "Deal not found.");
  if (deal.status !== "AWAITING_PAYMENT") throw dealNotPayable();

  const windowStart = new Date(Date.now() - 3_600_000);
  const initiationsThisHour = await countPaymentInitiationsForDealSince(id, windowStart);
  if (initiationsThisHour >= PLATFORM_POLICY.payments.maximumInitiationsPerHour) {
    throw new HttpError(
      429,
      "PAYMENT_INITIATION_LIMIT_REACHED",
      "Too many payment attempts for this Deal. Try again later.",
    );
  }

  const client = await requireClient(clientUserId);
  const providerTransactionId = `txn_${generateOpaqueToken(12)}`;

  const payment = await withTransaction(async (session) => {
    const claimed = await claimDealForPaymentInitiation(id, clientUserId, input.expectedDealRevision, { session });
    if (!claimed) throw dealNotPayable();
    const created = await createPayment(
      {
        dealId: id,
        payerUserId: clientUserId,
        provider: "SSLCOMMERZ",
        idempotencyKey: input.idempotencyKey,
        providerTransactionId,
        status: "PENDING",
        amountMinor: claimed.agreedRentAmountMinor,
        currency: claimed.currency,
      },
      { session },
    );
    await appendAuditLog(
      {
        actorUserId: clientUserId,
        actorRole: actor.role,
        action: "PAYMENT_INITIATED",
        targetType: "Payment",
        targetId: String(created._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: "Client initiated the Deal rent-payment checkout.",
        safeBefore: null,
        safeAfter: { dealId, amountMinor: created.amountMinor, currency: created.currency },
      },
      { session },
    );
    return created;
  });

  const redirectUrl = await requestCheckoutSession(
    backendOrigin,
    providerTransactionId,
    payment.amountMinor,
    payment.currency,
    client,
  );
  return { paymentId: String(payment._id), redirectUrl, expiresAt: checkoutExpiry(payment.createdAt) };
}

async function requireClient(clientUserId: Types.ObjectId) {
  const client = await findUserById(clientUserId);
  if (!client) throw new HttpError(404, "NOT_FOUND", "Account not found.");
  return client;
}

/**
 * Confirms the platform itself is set up to take payments and returns the public callback origin.
 * A missing setting is an operator problem, not a gateway outage, so it gets its own error code and a
 * log line naming exactly which settings are absent (names only — never their values).
 */
function requireCheckoutConfiguration(): string {
  const missing = [
    ["PUBLIC_BACKEND_ORIGIN", env.publicBackendOrigin],
    ["SSLCOMMERZ_STORE_ID", env.sslcommerzStoreId],
    ["SSLCOMMERZ_STORE_PASSWORD", env.sslcommerzStorePassword],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0 || !env.publicBackendOrigin) {
    console.error(JSON.stringify({ level: "error", event: "payment.checkout.misconfigured", missing }));
    throw paymentNotConfigured();
  }
  return env.publicBackendOrigin;
}

async function requestCheckoutSession(
  backendOrigin: string,
  transactionId: string,
  amountMinor: number,
  currency: string,
  client: { displayName: string; email: string },
) {
  let session: Awaited<ReturnType<typeof createSslcommerzSession>>;
  try {
    session = await createSslcommerzSession({
      transactionId,
      amountMinor,
      currency,
      successUrl: `${backendOrigin}/api/v1/webhooks/payments/success`,
      failUrl: `${backendOrigin}/api/v1/webhooks/payments/fail`,
      cancelUrl: `${backendOrigin}/api/v1/webhooks/payments/cancel`,
      ipnUrl: `${backendOrigin}/api/v1/webhooks/payments/ipn`,
      customerName: client.displayName,
      customerEmail: client.email,
    });
  } catch (error) {
    // No usable answer (network error, timeout, non-2xx): genuinely transient, so the Client may retry.
    console.error(JSON.stringify({ level: "error", event: "payment.checkout.gateway_failed", error: String(error) }));
    throw new HttpError(
      502,
      "PAYMENT_GATEWAY_UNAVAILABLE",
      "The payment gateway is temporarily unavailable. Retry shortly with the same request.",
    );
  }

  if (session.status !== "SUCCESS" || !session.GatewayPageURL) {
    // SSLCommerz answered and refused. Retrying will not help, so do not present it as an outage.
    const reason = session.failedreason ?? "No reason given.";
    console.error(JSON.stringify({ level: "error", event: "payment.checkout.gateway_rejected", reason }));
    if (MERCHANT_CREDENTIAL_REJECTION.test(reason)) throw paymentNotConfigured();
    throw new HttpError(
      502,
      "PAYMENT_GATEWAY_REJECTED",
      "The payment provider could not start this payment. Please contact support; your Deal is safe and still unpaid.",
    );
  }
  return session.GatewayPageURL;
}

/** SSLCommerz wording for a store ID/password mismatch or a store that is not active — an operator problem. */
const MERCHANT_CREDENTIAL_REJECTION = /credential|de-?activ|invalid store|store id/i;

function paymentNotConfigured() {
  return new HttpError(
    503,
    "PAYMENT_NOT_CONFIGURED",
    "Online payment is not available on this platform yet. Please contact support; your Deal is safe and still unpaid.",
  );
}

function checkoutExpiry(createdAt: Date) {
  return new Date(createdAt.getTime() + PLATFORM_POLICY.payments.checkoutSessionMinutes * 60_000);
}

function dealNotPayable() {
  return new HttpError(409, "DEAL_NOT_PAYABLE", "This Deal is no longer awaiting payment. Refresh and try again.");
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}
