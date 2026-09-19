import type { CurrencyCode, DealStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { DealModel } from "../models/Deal.js";
import { sessionOption, type ParticipantScope, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateDealInput {
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  successfulVisitId: Types.ObjectId;
  status?: DealStatus;
  currency?: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionRuleVersion: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
}

export async function createDeal(input: CreateDealInput, options: RepositoryWriteOptions = {}) {
  const deal = new DealModel(input);
  await deal.save(sessionOption(options));
  return deal;
}

/** Returns a Deal regardless of participant scope for authorized payment/webhook processing. */
export function findDealById(dealId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return DealModel.findById(dealId, null, sessionOption(options)).lean().exec();
}

export function findDealForParticipant(dealId: Types.ObjectId, scope: ParticipantScope) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };

  return DealModel.findOne({ _id: dealId, ...participantFilter })
    .lean()
    .exec();
}

export function listDealsForParticipant(scope: ParticipantScope, limit = 50) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };

  return DealModel.find(participantFilter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}

export function countDealsForParticipant(scope: ParticipantScope, statuses: DealStatus[]) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };
  return DealModel.countDocuments({ ...participantFilter, status: { $in: statuses } }).exec();
}

export function countDealsByStatuses(statuses: DealStatus[]) {
  return DealModel.countDocuments({ status: { $in: statuses } }).exec();
}

export function findDealBySuccessfulVisit(successfulVisitId: Types.ObjectId) {
  return DealModel.findOne({ successfulVisitId }).lean().exec();
}

export function findActiveReservationByProperty(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return DealModel.findOne({ propertyId, reservationActive: true }, null, sessionOption(options)).lean().exec();
}

/** Cancels only an unpaid reservation; paid or contact-released Deals remain financially immutable. */
export function cancelAwaitingPaymentDeal(
  dealId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  reason: string,
  options: RepositoryWriteOptions = {},
) {
  return DealModel.findOneAndUpdate(
    { _id: dealId, status: "AWAITING_PAYMENT", reservationActive: true },
    {
      $set: {
        status: "CANCELLED",
        reservationActive: false,
        cancelledAt: new Date(),
        cancelledByUserId: actorUserId,
        cancellationReason: reason,
      },
      $inc: { revision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Claims one still-awaiting Deal for payment initiation at the expected revision, incrementing
 * it so a concurrent cancellation or a stale re-initiation attempt fails its own conditional write.
 */
export function claimDealForPaymentInitiation(
  dealId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  expectedRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return DealModel.findOneAndUpdate(
    { _id: dealId, clientUserId, status: "AWAITING_PAYMENT", revision: expectedRevision },
    { $inc: { revision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Completes the Deal exactly once when its rent payment is verified: only a still-awaiting Deal transitions.
 * Paying the agreed rent is the last step, so contact is released and the Deal is completed at the same instant.
 * `reservationActive` is untouched (still true), so the property stays reserved and cannot be relisted.
 */
export function confirmDealPayment(dealId: Types.ObjectId, completedAt: Date, options: RepositoryWriteOptions = {}) {
  return DealModel.findOneAndUpdate(
    { _id: dealId, status: "AWAITING_PAYMENT" },
    { $set: { status: "COMPLETED", contactReleasedAt: completedAt, completedAt }, $inc: { revision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Maps each successful visit to the status of the Deal it produced, so visit views can show payment progress. */
export async function listDealStatusesBySuccessfulVisit(visitIds: Types.ObjectId[]) {
  if (visitIds.length === 0) return new Map<string, DealStatus>();
  const rows = await DealModel.find({ successfulVisitId: { $in: visitIds } })
    .select("successfulVisitId status")
    .lean()
    .exec();
  return new Map(rows.map((row) => [String(row.successfulVisitId), row.status]));
}

export async function listActiveReservationPropertyIds(propertyIds: Types.ObjectId[]) {
  if (propertyIds.length === 0) return new Set<string>();
  const rows = await DealModel.find({ propertyId: { $in: propertyIds }, reservationActive: true })
    .select("propertyId")
    .lean()
    .exec();
  return new Set(rows.map((row) => String(row.propertyId)));
}

export function listDealsForStaff(limit = 50) {
  return DealModel.find().sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}
