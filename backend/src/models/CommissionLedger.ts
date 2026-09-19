import { CURRENCY_CODES, type CurrencyCode } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import {
  auditedSchemaOptions,
  getOrCreateModel,
  protectAppendOnlyCollection,
  type AuditTimestamps,
} from "./model-helpers.js";

export interface CommissionLedger extends AuditTimestamps {
  dealId: Types.ObjectId;
  paymentId: Types.ObjectId;
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  currency: CurrencyCode;
  /** The rent the Client paid — equal to the Deal's agreed rent. */
  rentCollectedAmountMinor: number;
  commissionRuleVersion: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  confirmedAt: Date;
}

const commissionLedgerSchema = new Schema<CommissionLedger>(
  {
    dealId: { type: Schema.Types.ObjectId, required: true, ref: "Deal", immutable: true },
    paymentId: { type: Schema.Types.ObjectId, required: true, ref: "Payment", immutable: true },
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: "Property", immutable: true },
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    clientUserId: { type: Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
    currency: { type: String, required: true, enum: CURRENCY_CODES, immutable: true },
    rentCollectedAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger, immutable: true },
    commissionRuleVersion: { type: Number, required: true, min: 1, validate: Number.isInteger, immutable: true },
    commissionRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 10_000,
      validate: Number.isInteger,
      immutable: true,
    },
    commissionAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger, immutable: true },
    ownerPayoutAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger, immutable: true },
    confirmedAt: { type: Date, required: true, immutable: true },
  },
  auditedSchemaOptions,
);

commissionLedgerSchema.pre("validate", function () {
  if (this.commissionAmountMinor + this.ownerPayoutAmountMinor !== this.rentCollectedAmountMinor) {
    this.invalidate("commissionAmountMinor", "Commission and Owner payout must equal the rent collected.");
  }
});

commissionLedgerSchema.index({ dealId: 1 }, { name: "uq_commission_ledger_deal", unique: true });
commissionLedgerSchema.index({ paymentId: 1 }, { name: "uq_commission_ledger_payment", unique: true });
commissionLedgerSchema.index({ currency: 1, confirmedAt: -1 }, { name: "idx_commission_reports_currency_confirmed" });
commissionLedgerSchema.index({ ownerUserId: 1, confirmedAt: -1 }, { name: "idx_commission_reports_owner_confirmed" });
protectAppendOnlyCollection(commissionLedgerSchema, "CommissionLedger");

export const CommissionLedgerModel = getOrCreateModel("CommissionLedger", commissionLedgerSchema);
