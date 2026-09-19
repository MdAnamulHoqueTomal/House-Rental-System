import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import {
  getSslcommerzConfig,
  querySslcommerzTransactionByTranId,
  validateSslcommerzTransaction,
  verifySslcommerzIpnHash,
} from "../providers/sslcommerz.provider.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { confirmDealPayment, findDealById, findDealForParticipant } from "../repositories/deal.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import * as paymentRepo from "../repositories/payment.repository.js";
import { confirmPropertyDeal } from "../repositories/property.repository.js";
import { hashIdentifier, hashToken } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";

/** Parses, verifies, remotely validates, and idempotently applies an SSLCommerz IPN. */
export async function processSslcommerzIpn(rawPayload: Buffer) {
  const payload = Object.fromEntries(new URLSearchParams(rawPayload.toString("utf8")).entries());
  const validationId = required(payload, "val_id");
  const transactionId = required(payload, "tran_id");
  const config = getSslcommerzConfig();

  if (!verifySslcommerzIpnHash(payload, config.storePassword)) {
    throw new HttpError(401, "IPN_SIGNATURE_INVALID", "SSLCommerz IPN signature is invalid.");
  }
  if (payload.status !== "VALID") {
    return { accepted: true, confirmed: false, providerStatus: payload.status ?? "UNKNOWN" };
  }

  let providerValidation;
  try {
    providerValidation = await validateSslcommerzTransaction(validationId, config);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "payment.ipn.validation_failed", error: String(error) }));
    throw new HttpError(502, "PAYMENT_VALIDATION_UNAVAILABLE", "Payment validation is temporarily unavailable.");
  }

  if (
    providerValidation.APIConnect !== "DONE" ||
    providerValidation.status !== "VALIDATED" ||
    providerValidation.tran_id !== transactionId ||
    providerValidation.val_id !== validationId
  ) {
    throw new HttpError(400, "IPN_VALIDATION_FAILED", "SSLCommerz could not validate this payment notification.");
  }

  const payment = await paymentRepo.findPaymentByProviderTransactionId("SSLCOMMERZ", transactionId);
  if (!payment) throw new HttpError(404, "PAYMENT_NOT_FOUND", "Payment attempt was not found.");
  if (
    providerValidation.currency !== payment.currency ||
    parseMinor(providerValidation.amount) !== payment.amountMinor
  ) {
    throw new HttpError(
      400,
      "IPN_PAYMENT_MISMATCH",
      "Validated payment amount or currency does not match the payment attempt.",
    );
  }
  if (String(providerValidation.risk_level ?? "0") !== "0") {
    throw new HttpError(409, "PAYMENT_RISK_REVIEW_REQUIRED", "Payment requires manual risk review.");
  }

  const confirmed = await completeVerifiedPayment(payment, {
    validationId,
    eventType: "VALIDATED_IPN",
    payloadHash: hashToken(rawPayload.toString("utf8")),
    auditRequestId: `ipn:${validationId}`,
    auditIpLabel: "sslcommerz-ipn",
    auditUserAgent: "SSLCommerz verified IPN",
  });

  return { accepted: true, confirmed, providerStatus: providerValidation.status };
}

const PAID_DEAL_STATUSES = ["PAYMENT_CONFIRMED", "CONTACT_RELEASED", "COMPLETED"];

/**
 * Lets a Client have the server check their own Deal's pending payments directly with SSLCommerz.
 *
 * The result is authoritative because it comes from SSLCommerz, never from the browser: the transaction ID must belong
 * to one of this Client's own pending payments, the gateway must report a VALID transaction for that exact ID, and its
 * amount and currency must equal what we charged. It then goes through the same exactly-once completion as an IPN (same
 * `val_id` idempotency key), so a late IPN afterwards is a harmless no-op. This recovers a paid Deal whose IPN was
 * delayed or dropped — and in local development, where SSLCommerz can never reach this server.
 */
export async function verifyDealPaymentWithGateway(actor: { id: string; role: UserRole }, dealId: string) {
  if (actor.role !== "CLIENT") throw new HttpError(403, "FORBIDDEN", "Only the Client can check a Deal's payment.");
  if (!Types.ObjectId.isValid(dealId)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  const id = new Types.ObjectId(dealId);
  const clientUserId = new Types.ObjectId(actor.id);

  const deal = await findDealForParticipant(id, { userId: clientUserId, role: "CLIENT" });
  if (!deal) throw new HttpError(404, "NOT_FOUND", "Deal not found.");
  if (deal.status !== "AWAITING_PAYMENT") {
    return { confirmed: PAID_DEAL_STATUSES.includes(deal.status), dealStatus: deal.status, providerStatus: null };
  }

  let providerStatus: string | null = null;
  for (const payment of await paymentRepo.listPendingPaymentsForDeal(id, clientUserId)) {
    const transactionId = payment.providerTransactionId;
    if (!transactionId) continue;

    let transactions;
    try {
      transactions = await querySslcommerzTransactionByTranId(transactionId);
    } catch (error) {
      console.error(JSON.stringify({ level: "error", event: "payment.query.failed", error: String(error) }));
      throw new HttpError(502, "PAYMENT_VALIDATION_UNAVAILABLE", "Payment status could not be checked right now.");
    }

    const paid = transactions.find(
      (candidate) =>
        candidate.tran_id === transactionId &&
        (candidate.status === "VALID" || candidate.status === "VALIDATED") &&
        Boolean(candidate.val_id),
    );
    if (!paid) {
      providerStatus = transactions[0]?.status ?? "NOT_FOUND";
      continue;
    }
    if (
      paid.currency !== payment.currency ||
      parseMinor(paid.amount) !== payment.amountMinor ||
      String(paid.risk_level ?? "0") !== "0"
    ) {
      providerStatus = "MISMATCH";
      await paymentRepo.flagPaymentReconciliation(payment._id, "GATEWAY_QUERY_MISMATCH");
      continue;
    }

    const confirmed = await completeVerifiedPayment(payment, {
      validationId: paid.val_id!,
      eventType: "GATEWAY_QUERY",
      payloadHash: hashToken(JSON.stringify(paid)),
      auditRequestId: `query:${paid.val_id}`,
      auditIpLabel: "sslcommerz-query",
      auditUserAgent: "SSLCommerz transaction query",
    });
    const refreshed = await findDealForParticipant(id, { userId: clientUserId, role: "CLIENT" });
    return {
      confirmed: confirmed || PAID_DEAL_STATUSES.includes(refreshed?.status ?? ""),
      dealStatus: refreshed?.status ?? deal.status,
      providerStatus: paid.status ?? null,
    };
  }

  return { confirmed: false, dealStatus: deal.status, providerStatus };
}

/** Where the verified evidence for a payment came from; recorded on the webhook event and the audit entry. */
interface VerifiedPaymentSource {
  /** SSLCommerz `val_id`: the idempotency key shared by the IPN and the gateway check, so they can never double-apply. */
  validationId: string;
  eventType: "VALIDATED_IPN" | "GATEWAY_QUERY";
  payloadHash: string;
  auditRequestId: string;
  auditIpLabel: string;
  auditUserAgent: string;
}

/**
 * Applies one provider-verified payment exactly once: confirms the Payment, completes the Deal, holds the property,
 * appends the immutable ledger entry, audits, and notifies — all in a single transaction. Returns false (a clean
 * no-op) when this evidence was already applied or the Deal is no longer payable.
 */
async function completeVerifiedPayment(
  payment: NonNullable<Awaited<ReturnType<typeof paymentRepo.findPaymentByProviderTransactionId>>>,
  source: VerifiedPaymentSource,
): Promise<boolean> {
  const transactionId = payment.providerTransactionId!;
  return withTransaction(async (session) => {
    // Check-before-insert makes this callback safe to silently retry: a transaction's commit can be
    // retried by the driver after an ambiguous result, and re-running a raw insert on retry would hit
    // this same unique index and abort the transaction. Detecting a prior event first (this session
    // sees its own not-yet-committed writes too) turns a retry into a clean no-op instead.
    const existing = await paymentRepo.findWebhookEvent("SSLCOMMERZ", source.validationId, { session });
    if (existing) return false;

    const event = await paymentRepo.appendPaymentWebhookEvent(
      {
        provider: "SSLCOMMERZ",
        providerEventId: source.validationId,
        providerTransactionId: transactionId,
        eventType: source.eventType,
        status: "VERIFIED",
        payloadHash: source.payloadHash,
      },
      { session },
    );

    // Re-check the Deal is still payable inside this transaction's snapshot before confirming money.
    // A Deal cancelled between checkout initiation and a delayed IPN must never be silently paid.
    const deal = await findDealById(payment.dealId, { session });
    if (!deal || deal.status !== "AWAITING_PAYMENT") {
      await paymentRepo.flagPaymentReconciliation(payment._id, "DEAL_NOT_PAYABLE_AT_IPN", { session });
      event.status = "REJECTED";
      event.safeErrorCode = "DEAL_NOT_PAYABLE_AT_IPN";
      event.processedAt = new Date();
      await event.save({ session });
      return false;
    }

    // The Deal is completed only by paying its whole agreed rent. A payment priced any other way (for example
    // a session created before rent-only pricing) must never complete a Deal, however valid it is at the gateway.
    if (payment.amountMinor !== deal.agreedRentAmountMinor) {
      await paymentRepo.flagPaymentReconciliation(payment._id, "PAYMENT_AMOUNT_NOT_AGREED_RENT", { session });
      event.status = "REJECTED";
      event.safeErrorCode = "PAYMENT_AMOUNT_NOT_AGREED_RENT";
      event.processedAt = new Date();
      await event.save({ session });
      return false;
    }

    const updated = await paymentRepo.confirmPaymentFromWebhook(payment._id, transactionId, event._id, new Date(), {
      session,
    });
    if (!updated)
      throw new HttpError(409, "PAYMENT_ALREADY_PROCESSED", "Payment notification has already been processed.");

    const confirmedAt = updated.confirmedAt!;
    const confirmedDeal = await confirmDealPayment(deal._id, confirmedAt, { session });
    if (!confirmedDeal) {
      throw new Error(
        `Deal ${String(deal._id)} left AWAITING_PAYMENT inside the same transaction snapshot; refusing to confirm payment ${String(payment._id)} without a consistent Deal transition.`,
      );
    }
    const confirmedProperty = await confirmPropertyDeal(deal.propertyId, { session });
    if (!confirmedProperty) {
      throw new Error(
        `Property ${String(deal.propertyId)} was not in the expected reserved-active state for Deal ${String(deal._id)}.`,
      );
    }
    await paymentRepo.appendCommissionLedger(
      {
        dealId: deal._id,
        paymentId: payment._id,
        propertyId: deal.propertyId,
        ownerUserId: deal.ownerUserId,
        clientUserId: deal.clientUserId,
        currency: deal.currency,
        rentCollectedAmountMinor: deal.agreedRentAmountMinor,
        commissionRuleVersion: deal.commissionRuleVersion,
        commissionRateBps: deal.commissionRateBps,
        commissionAmountMinor: deal.commissionAmountMinor,
        ownerPayoutAmountMinor: deal.ownerPayoutAmountMinor,
        confirmedAt,
      },
      { session },
    );
    await appendAuditLog(
      {
        actorUserId: deal.clientUserId,
        actorRole: "CLIENT",
        action: "PAYMENT_CONFIRMED",
        targetType: "Deal",
        targetId: String(deal._id),
        requestId: source.auditRequestId,
        ipHash: hashIdentifier(source.auditIpLabel),
        userAgentSummary: source.auditUserAgent,
        reason: "SSLCommerz verified the rent payment; the Deal is completed.",
        safeBefore: { status: "AWAITING_PAYMENT" },
        safeAfter: { status: confirmedDeal.status, paymentId: String(payment._id) },
      },
      { session },
    );
    for (const recipientUserId of [deal.ownerUserId, deal.clientUserId]) {
      await createNotification(
        {
          recipientUserId,
          type: "PAYMENT",
          title: "Payment confirmed — Deal completed",
          body: "The rent payment was verified and this Deal is now completed. Contact details are now available.",
          route: "/my-deals",
        },
        { session },
      );
    }

    event.status = "PROCESSED";
    event.processedPaymentId = payment._id;
    event.processedAt = new Date();
    await event.save({ session });
    return true;
  });
}

function required(payload: Record<string, string>, key: string): string {
  const value = payload[key]?.trim();
  if (!value) throw new HttpError(400, "IPN_PAYLOAD_INVALID", `SSLCommerz IPN is missing ${key}.`);
  return value;
}

function parseMinor(amount: string | undefined): number {
  if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount)) return Number.NaN;
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
