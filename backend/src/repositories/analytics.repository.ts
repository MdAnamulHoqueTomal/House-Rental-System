import type { CurrencyCode, DealStatus, UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import { CommissionLedgerModel } from "../models/CommissionLedger.js";
import { DealModel } from "../models/Deal.js";
import { PropertyModel } from "../models/Property.js";
import { UserModel } from "../models/User.js";
import { VisitRequestModel } from "../models/VisitRequest.js";

const AGGREGATION_MAX_TIME_MS = 8_000;

export function countPropertiesListedInRange(startAt: Date, endAt: Date) {
  return PropertyModel.countDocuments({ createdAt: { $gte: startAt, $lte: endAt } })
    .maxTimeMS(AGGREGATION_MAX_TIME_MS)
    .exec();
}

export interface DealRangeBreakdown {
  totalBookings: number;
  propertiesBooked: number;
  statusCounts: Partial<Record<DealStatus, number>>;
}

/** One bounded pipeline for total bookings, distinct booked Properties, and the current-status breakdown. */
export async function dealRangeBreakdown(startAt: Date, endAt: Date): Promise<DealRangeBreakdown> {
  const [result] = await DealModel.aggregate<{
    total: Array<{ count: number }>;
    distinctProperties: Array<{ count: number }>;
    statusBreakdown: Array<{ _id: DealStatus; count: number }>;
  }>(
    [
      { $match: { createdAt: { $gte: startAt, $lte: endAt } } },
      {
        $facet: {
          total: [{ $count: "count" }],
          distinctProperties: [{ $group: { _id: "$propertyId" } }, { $count: "count" }],
          statusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        },
      },
    ],
    { maxTimeMS: AGGREGATION_MAX_TIME_MS },
  ).exec();

  const statusCounts: Partial<Record<DealStatus, number>> = {};
  for (const row of result?.statusBreakdown ?? []) statusCounts[row._id] = row.count;

  return {
    totalBookings: result?.total[0]?.count ?? 0,
    propertiesBooked: result?.distinctProperties[0]?.count ?? 0,
    statusCounts,
  };
}

export interface TopBookedProperty {
  propertyId: Types.ObjectId;
  title: string;
  ownerId: Types.ObjectId;
  count: number;
}

/** Deterministic top-N booked Properties (by Deal creation count) with a stable id tie-break. */
export async function topBookedProperties(startAt: Date, endAt: Date, limit: number): Promise<TopBookedProperty[]> {
  const rows = await DealModel.aggregate<{
    _id: Types.ObjectId;
    count: number;
    property: { title: string; ownerUserId: Types.ObjectId } | null;
  }>(
    [
      { $match: { createdAt: { $gte: startAt, $lte: endAt } } },
      { $group: { _id: "$propertyId", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: limit },
      {
        $lookup: {
          from: PropertyModel.collection.name,
          localField: "_id",
          foreignField: "_id",
          pipeline: [{ $project: { title: 1, ownerUserId: 1 } }],
          as: "properties",
        },
      },
      { $set: { property: { $arrayElemAt: ["$properties", 0] } } },
      { $unset: "properties" },
    ],
    { maxTimeMS: AGGREGATION_MAX_TIME_MS },
  ).exec();

  return rows
    .filter((row) => row.property !== null)
    .map((row) => ({
      propertyId: row._id,
      title: row.property!.title,
      ownerId: row.property!.ownerUserId,
      count: row.count,
    }));
}

export function countVisitRequestsInRange(startAt: Date, endAt: Date) {
  return VisitRequestModel.countDocuments({ requestedAt: { $gte: startAt, $lte: endAt } })
    .maxTimeMS(AGGREGATION_MAX_TIME_MS)
    .exec();
}

export function countCompletedVisitsInRange(startAt: Date, endAt: Date) {
  return VisitRequestModel.countDocuments({ visitedAt: { $gte: startAt, $lte: endAt } })
    .maxTimeMS(AGGREGATION_MAX_TIME_MS)
    .exec();
}

export interface CurrencyLedgerTotals {
  rentCollectedByCurrency: Array<{ currency: CurrencyCode; amountMinor: number }>;
  commissionByCurrency: Array<{ currency: CurrencyCode; amountMinor: number }>;
  ownerPayoutByCurrency: Array<{ currency: CurrencyCode; amountMinor: number }>;
}

/** Sums verified, immutable ledger amounts by `confirmedAt`, grouped by currency — the sole revenue source of truth. */
export async function confirmedLedgerTotalsInRange(startAt: Date, endAt: Date): Promise<CurrencyLedgerTotals> {
  const rows = await CommissionLedgerModel.aggregate<{
    _id: CurrencyCode;
    rentCollected: number;
    commission: number;
    ownerPayout: number;
  }>(
    [
      { $match: { confirmedAt: { $gte: startAt, $lte: endAt } } },
      {
        $group: {
          _id: "$currency",
          rentCollected: { $sum: "$rentCollectedAmountMinor" },
          commission: { $sum: "$commissionAmountMinor" },
          ownerPayout: { $sum: "$ownerPayoutAmountMinor" },
        },
      },
    ],
    { maxTimeMS: AGGREGATION_MAX_TIME_MS },
  ).exec();

  return {
    rentCollectedByCurrency: rows.map((row) => ({ currency: row._id, amountMinor: row.rentCollected })),
    commissionByCurrency: rows.map((row) => ({ currency: row._id, amountMinor: row.commission })),
    ownerPayoutByCurrency: rows.map((row) => ({ currency: row._id, amountMinor: row.ownerPayout })),
  };
}

export interface RoleGrowth {
  totalAllTime: number;
  newInRange: number;
}

/** Current all-time total and range-cohort new Users for one role. */
export async function userRoleGrowth(role: UserRole, startAt: Date, endAt: Date): Promise<RoleGrowth> {
  const [totalAllTime, newInRange] = await Promise.all([
    UserModel.countDocuments({ role }).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
    UserModel.countDocuments({ role, createdAt: { $gte: startAt, $lte: endAt } })
      .maxTimeMS(AGGREGATION_MAX_TIME_MS)
      .exec(),
  ]);
  return { totalAllTime, newInRange };
}

export interface BookingDrilldownRow {
  dealId: Types.ObjectId;
  propertyId: Types.ObjectId;
  propertyTitle: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  status: DealStatus;
  currency: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  createdAt: Date;
}

/** Paginated, safely projected booking drill-down — participant display names only, never contact fields. */
export async function listBookingsDrilldown(startAt: Date, endAt: Date, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const match = { createdAt: { $gte: startAt, $lte: endAt } };
  const [rows, total] = await Promise.all([
    DealModel.aggregate<{
      _id: Types.ObjectId;
      propertyId: Types.ObjectId;
      status: DealStatus;
      currency: CurrencyCode;
      agreedRentAmountMinor: number;
      commissionAmountMinor: number;
      ownerPayoutAmountMinor: number;
      createdAt: Date;
      property: { title: string } | null;
      owner: { displayName: string } | null;
      client: { displayName: string } | null;
    }>(
      [
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $lookup: {
            from: PropertyModel.collection.name,
            localField: "propertyId",
            foreignField: "_id",
            pipeline: [{ $project: { title: 1 } }],
            as: "properties",
          },
        },
        {
          $lookup: {
            from: UserModel.collection.name,
            localField: "ownerUserId",
            foreignField: "_id",
            pipeline: [{ $project: { displayName: 1 } }],
            as: "owners",
          },
        },
        {
          $lookup: {
            from: UserModel.collection.name,
            localField: "clientUserId",
            foreignField: "_id",
            pipeline: [{ $project: { displayName: 1 } }],
            as: "clients",
          },
        },
        {
          $set: {
            property: { $arrayElemAt: ["$properties", 0] },
            owner: { $arrayElemAt: ["$owners", 0] },
            client: { $arrayElemAt: ["$clients", 0] },
          },
        },
        { $unset: ["properties", "owners", "clients"] },
      ],
      { maxTimeMS: AGGREGATION_MAX_TIME_MS },
    ).exec(),
    DealModel.countDocuments(match).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
  ]);

  const bookings: BookingDrilldownRow[] = rows.map((row) => ({
    dealId: row._id,
    propertyId: row.propertyId,
    propertyTitle: row.property?.title ?? "Unavailable property",
    ownerDisplayName: row.owner?.displayName ?? "Unavailable Owner",
    clientDisplayName: row.client?.displayName ?? "Unavailable Client",
    status: row.status,
    currency: row.currency,
    agreedRentAmountMinor: row.agreedRentAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    createdAt: row.createdAt,
  }));

  return { bookings, total };
}
