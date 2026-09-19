import {
  CURRENCY_CODES,
  PAYMENT_ATTEMPT_STATUSES,
  PAYMENT_PROVIDERS,
  type CurrencyCode,
  type PaymentAttemptStatus,
  type PaymentProvider,
} from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface ReconciliationAlert {
  code: string;
  detectedAt: Date;
  resolvedAt: Date | null;
}

export interface Payment extends AuditTimestamps {
  dealId: Types.ObjectId;
  payerUserId: Types.ObjectId;
  provider: PaymentProvider;
  idempotencyKey: string;
  providerTransactionId: string | null;
  status: PaymentAttemptStatus;
  amountMinor: number;
  currency: CurrencyCode;
  confirmedAt: Date | null;
  confirmedByWebhookEventId: Types.ObjectId | null;
  failureCode: string | null;
  reconciliationAlerts: ReconciliationAlert[];
}

const reconciliationAlertSchema = new Schema<ReconciliationAlert>(
  {
    code: { type: String, required: true, trim: true, maxlength: 120 },
    detectedAt: { type: Date, required: true },
    resolvedAt: { type: Date, default: null },
  },
  { _id: false, versionKey: false },
);

const paymentSchema = new Schema<Payment>(
  {
    dealId: { type: Schema.Types.ObjectId, required: true, ref: "Deal" },
    payerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    provider: { type: String, required: true, enum: PAYMENT_PROVIDERS, default: "SSLCOMMERZ" },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 160 },
    providerTransactionId: { type: String, trim: true, maxlength: 160, default: null },
    status: { type: String, required: true, enum: PAYMENT_ATTEMPT_STATUSES, default: "PENDING" },
    amountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
    currency: { type: String, required: true, enum: CURRENCY_CODES, default: "BDT" },
    confirmedAt: { type: Date, default: null },
    confirmedByWebhookEventId: {
      type: Schema.Types.ObjectId,
      ref: "PaymentWebhookEvent",
      default: null,
    },
    failureCode: { type: String, trim: true, maxlength: 120, default: null },
    reconciliationAlerts: { type: [reconciliationAlertSchema], default: [] },
  },
  auditedSchemaOptions,
);

paymentSchema.pre("validate", function () {
  if (
    this.status === "CONFIRMED" &&
    (!this.confirmedAt || !this.confirmedByWebhookEventId || !this.providerTransactionId)
  ) {
    this.invalidate("confirmedAt", "A confirmed payment requires verified webhook metadata.");
  }
  if (this.status !== "CONFIRMED" && (this.confirmedAt || this.confirmedByWebhookEventId)) {
    this.invalidate("confirmedAt", "Only a confirmed payment may contain confirmation metadata.");
  }
});

paymentSchema.index({ idempotencyKey: 1 }, { name: "uq_payments_idempotency", unique: true });
paymentSchema.index(
  { provider: 1, providerTransactionId: 1 },
  {
    name: "uq_payments_provider_transaction",
    unique: true,
    partialFilterExpression: { providerTransactionId: { $type: "string" } },
  },
);
paymentSchema.index({ dealId: 1, status: 1, createdAt: -1 }, { name: "idx_payments_deal_status_created" });
paymentSchema.index({ payerUserId: 1, status: 1, createdAt: -1 }, { name: "idx_payments_payer_status_created" });

export const PaymentModel = getOrCreateModel("Payment", paymentSchema);
