import { CURRENCY_CODES, DEAL_STATUSES, type CurrencyCode, type DealStatus } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

// A paid, COMPLETED Deal still holds the property: only cancellation releases a reservation.
const RESERVING_DEAL_STATUSES: DealStatus[] = [
  "AWAITING_PAYMENT",
  "PAYMENT_CONFIRMED",
  "CONTACT_RELEASED",
  "COMPLETED",
];

export interface Deal extends AuditTimestamps {
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  successfulVisitId: Types.ObjectId;
  status: DealStatus;
  currency: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionRuleVersion: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  reservationActive: boolean;
  revision: number;
  contactReleasedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancelledByUserId: Types.ObjectId | null;
  cancellationReason: string | null;
}

const dealSchema = new Schema<Deal>(
  {
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: "Property" },
    ownerUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    clientUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    successfulVisitId: { type: Schema.Types.ObjectId, required: true, ref: "VisitRequest" },
    status: { type: String, required: true, enum: DEAL_STATUSES, default: "AWAITING_PAYMENT" },
    currency: { type: String, required: true, enum: CURRENCY_CODES, default: "BDT" },
    agreedRentAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
    commissionRuleVersion: { type: Number, required: true, min: 1, validate: Number.isInteger },
    commissionRateBps: { type: Number, required: true, min: 0, max: 10_000, validate: Number.isInteger },
    commissionAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
    ownerPayoutAmountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
    reservationActive: { type: Boolean, required: true, default: true, select: false },
    revision: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
    contactReleasedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: null },
  },
  auditedSchemaOptions,
);

dealSchema.pre("validate", function () {
  this.reservationActive = RESERVING_DEAL_STATUSES.includes(this.status);

  if (this.commissionAmountMinor + this.ownerPayoutAmountMinor !== this.agreedRentAmountMinor) {
    this.invalidate("commissionAmountMinor", "Commission and Owner payout must equal the agreed rent.");
  }
  if (["CONTACT_RELEASED", "COMPLETED"].includes(this.status) && !this.contactReleasedAt) {
    this.invalidate("contactReleasedAt", "This Deal state requires contact release.");
  }
  if (this.status === "COMPLETED" && !this.completedAt) {
    this.invalidate("completedAt", "A completed Deal requires a completion timestamp.");
  }
  if (this.status === "CANCELLED" && (!this.cancelledAt || !this.cancelledByUserId || !this.cancellationReason)) {
    this.invalidate("cancelledAt", "A cancelled Deal requires staff attribution, timestamp, and reason.");
  }
});

dealSchema.index({ successfulVisitId: 1 }, { name: "uq_deals_successful_visit", unique: true });
dealSchema.index(
  { propertyId: 1 },
  {
    name: "uq_deals_active_property_reservation",
    unique: true,
    partialFilterExpression: { reservationActive: true },
  },
);
dealSchema.index({ ownerUserId: 1, status: 1, createdAt: -1 }, { name: "idx_deals_owner_status_created" });
dealSchema.index({ clientUserId: 1, status: 1, createdAt: -1 }, { name: "idx_deals_client_status_created" });
/** Supports Super Admin analytics range aggregations and the paginated bookings drill-down. */
dealSchema.index({ createdAt: 1 }, { name: "idx_deals_created_at" });

export const DealModel = getOrCreateModel("Deal", dealSchema);
