import { PAYMENT_PROVIDERS, type PaymentProvider } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export const PAYMENT_WEBHOOK_EVENT_STATUSES = ["RECEIVED", "VERIFIED", "REJECTED", "PROCESSED"] as const;
export type PaymentWebhookEventStatus = (typeof PAYMENT_WEBHOOK_EVENT_STATUSES)[number];

export interface PaymentWebhookEvent extends AuditTimestamps {
  provider: PaymentProvider;
  providerEventId: string;
  providerTransactionId: string;
  eventType: string;
  status: PaymentWebhookEventStatus;
  attemptCount: number;
  payloadHash: string;
  safeErrorCode: string | null;
  processedPaymentId: Types.ObjectId | null;
  processedAt: Date | null;
}

const paymentWebhookEventSchema = new Schema<PaymentWebhookEvent>(
  {
    provider: { type: String, required: true, enum: PAYMENT_PROVIDERS, default: "SSLCOMMERZ" },
    providerEventId: { type: String, required: true, trim: true, maxlength: 200 },
    providerTransactionId: { type: String, required: true, trim: true, maxlength: 160 },
    eventType: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      required: true,
      enum: PAYMENT_WEBHOOK_EVENT_STATUSES,
      default: "RECEIVED",
    },
    attemptCount: { type: Number, required: true, min: 1, default: 1, validate: Number.isInteger },
    payloadHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, select: false },
    safeErrorCode: { type: String, trim: true, maxlength: 120, default: null },
    processedPaymentId: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
    processedAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

paymentWebhookEventSchema.index(
  { provider: 1, providerEventId: 1 },
  { name: "uq_payment_webhook_provider_event", unique: true },
);
paymentWebhookEventSchema.index(
  { providerTransactionId: 1, createdAt: -1 },
  { name: "idx_payment_webhook_transaction_created" },
);
paymentWebhookEventSchema.index(
  { status: 1, attemptCount: 1, createdAt: 1 },
  { name: "idx_payment_webhook_status_attempts" },
);

export const PaymentWebhookEventModel = getOrCreateModel("PaymentWebhookEvent", paymentWebhookEventSchema);
