import type { CurrencyCode, PaymentAttemptStatus, PaymentProvider } from "@rental/contracts";
import type { Types } from "mongoose";

import { CommissionLedgerModel } from "../models/CommissionLedger.js";
import { PaymentModel } from "../models/Payment.js";
import { PaymentWebhookEventModel, type PaymentWebhookEventStatus } from "../models/PaymentWebhookEvent.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreatePaymentInput {
  dealId: Types.ObjectId;
  payerUserId: Types.ObjectId;
  provider?: PaymentProvider;
  idempotencyKey: string;
  providerTransactionId?: string | null;
  status?: PaymentAttemptStatus;
  amountMinor: number;
  currency?: CurrencyCode;
}

export interface CreateWebhookEventInput {
  provider?: PaymentProvider;
  providerEventId: string;
  providerTransactionId: string;
  eventType: string;
  status?: PaymentWebhookEventStatus;
  attemptCount?: number;
  payloadHash: string;
}

export interface AppendCommissionLedgerInput {
  dealId: Types.ObjectId;
  paymentId: Types.ObjectId;
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  currency: CurrencyCode;
  rentCollectedAmountMinor: number;
  commissionRuleVersion: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  confirmedAt: Date;
}

export async function createPayment(input: CreatePaymentInput, options: RepositoryWriteOptions = {}) {
  const payment = new PaymentModel(input);
  await payment.save(sessionOption(options));
  return payment;
}

export async function appendPaymentWebhookEvent(input: CreateWebhookEventInput, options: RepositoryWriteOptions = {}) {
  const event = new PaymentWebhookEventModel(input);
  await event.save(sessionOption(options));
  return event;
}

export async function appendCommissionLedger(input: AppendCommissionLedgerInput, options: RepositoryWriteOptions = {}) {
  const ledger = new CommissionLedgerModel(input);
  await ledger.save(sessionOption(options));
  return ledger;
}

export function findPaymentByIdempotencyKey(idempotencyKey: string) {
  return PaymentModel.findOne({ idempotencyKey }).lean().exec();
}

/** Counts checkout initiations for one Deal within a bounded window to enforce the hourly initiation cap. */
export function countPaymentInitiationsForDealSince(dealId: Types.ObjectId, since: Date) {
  return PaymentModel.countDocuments({ dealId, createdAt: { $gte: since } }).exec();
}

/** A payer's still-pending payments for one Deal, newest first — the candidates a gateway check may confirm. */
export function listPendingPaymentsForDeal(dealId: Types.ObjectId, payerUserId: Types.ObjectId) {
  return PaymentModel.find({ dealId, payerUserId, status: "PENDING" }).sort({ createdAt: -1 }).limit(5).lean().exec();
}

export function findPaymentForPayer(paymentId: Types.ObjectId, payerUserId: Types.ObjectId) {
  return PaymentModel.findOne({ _id: paymentId, payerUserId }).lean().exec();
}

/** Finds the internal payment attempt matched to the merchant transaction identifier sent in IPN. */
export function findPaymentByProviderTransactionId(provider: PaymentProvider, providerTransactionId: string) {
  return PaymentModel.findOne({ provider, providerTransactionId }).lean().exec();
}

/** Marks one pending payment confirmed exactly once after authoritative provider validation. */
export function confirmPaymentFromWebhook(
  paymentId: Types.ObjectId,
  providerTransactionId: string,
  webhookEventId: Types.ObjectId,
  confirmedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return PaymentModel.findOneAndUpdate(
    { _id: paymentId, status: "PENDING", providerTransactionId },
    { $set: { status: "CONFIRMED", confirmedAt, confirmedByWebhookEventId: webhookEventId, failureCode: null } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/** Records a payment/Deal state anomaly for manual review without changing the Payment's status. */
export function flagPaymentReconciliation(
  paymentId: Types.ObjectId,
  code: string,
  options: RepositoryWriteOptions = {},
) {
  return PaymentModel.findOneAndUpdate(
    { _id: paymentId },
    { $push: { reconciliationAlerts: { code, detectedAt: new Date(), resolvedAt: null } } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function findWebhookEvent(
  provider: PaymentProvider,
  providerEventId: string,
  options: RepositoryWriteOptions = {},
) {
  return PaymentWebhookEventModel.findOne({ provider, providerEventId }, null, sessionOption(options)).lean().exec();
}

export function listCommissionReportEntries(start: Date, end: Date, limit = 100) {
  return CommissionLedgerModel.find({ confirmedAt: { $gte: start, $lt: end } })
    .sort({ confirmedAt: -1, _id: -1 })
    .limit(Math.min(limit, 100))
    .lean()
    .exec();
}
