import type { CurrencyCode, DealStatus, VisitStatus } from "@rental/contracts";
import { Types } from "mongoose";

import { AgentProfileModel } from "../models/AgentProfile.js";
import { CommissionLedgerModel } from "../models/CommissionLedger.js";
import { DealModel } from "../models/Deal.js";
import { PropertyModel } from "../models/Property.js";
import { UserModel } from "../models/User.js";
import { VisitRequestModel, type OfficialVisitOutcome } from "../models/VisitRequest.js";

const AGGREGATION_MAX_TIME_MS = 8_000;

export interface VisitReportRow {
  visitId: Types.ObjectId;
  propertyId: Types.ObjectId;
  propertyTitle: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  status: VisitStatus;
  requestedAt: Date;
  scheduledFor: Date | null;
  visitedAt: Date | null;
  officialOutcome: OfficialVisitOutcome | null;
}

/** One row per VisitRequest in range — the identity-bearing complement to the aggregate view-count metric. */
export async function listVisitsReport(startAt: Date, endAt: Date, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const match = { requestedAt: { $gte: startAt, $lte: endAt } };
  const [rows, total] = await Promise.all([
    VisitRequestModel.aggregate<{
      _id: Types.ObjectId;
      propertyId: Types.ObjectId;
      status: VisitStatus;
      requestedAt: Date;
      scheduledFor: Date | null;
      visitedAt: Date | null;
      officialOutcome: OfficialVisitOutcome | null;
      property: { title: string } | null;
      owner: { displayName: string } | null;
      client: { displayName: string } | null;
    }>(
      [
        { $match: match },
        { $sort: { requestedAt: -1, _id: -1 } },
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
    VisitRequestModel.countDocuments(match).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
  ]);

  const visits: VisitReportRow[] = rows.map((row) => ({
    visitId: row._id,
    propertyId: row.propertyId,
    propertyTitle: row.property?.title ?? "Unavailable property",
    ownerDisplayName: row.owner?.displayName ?? "Unavailable Owner",
    clientDisplayName: row.client?.displayName ?? "Unavailable Client",
    status: row.status,
    requestedAt: row.requestedAt,
    scheduledFor: row.scheduledFor,
    visitedAt: row.visitedAt,
    officialOutcome: row.officialOutcome,
  }));

  return { visits, total };
}

export interface RevenueReportRow {
  dealId: Types.ObjectId;
  propertyId: Types.ObjectId;
  propertyTitle: string;
  ownerDisplayName: string;
  currency: CurrencyCode;
  rentCollectedAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  confirmedAt: Date;
}

/** One row per confirmed, immutable commission-ledger entry in range — the sole revenue source of truth. */
export async function listRevenueReport(startAt: Date, endAt: Date, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const match = { confirmedAt: { $gte: startAt, $lte: endAt } };
  const [rows, total] = await Promise.all([
    CommissionLedgerModel.aggregate<{
      dealId: Types.ObjectId;
      propertyId: Types.ObjectId;
      currency: CurrencyCode;
      rentCollectedAmountMinor: number;
      commissionAmountMinor: number;
      ownerPayoutAmountMinor: number;
      confirmedAt: Date;
      property: { title: string } | null;
      owner: { displayName: string } | null;
    }>(
      [
        { $match: match },
        { $sort: { confirmedAt: -1, _id: -1 } },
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
          $set: {
            property: { $arrayElemAt: ["$properties", 0] },
            owner: { $arrayElemAt: ["$owners", 0] },
          },
        },
        { $unset: ["properties", "owners"] },
      ],
      { maxTimeMS: AGGREGATION_MAX_TIME_MS },
    ).exec(),
    CommissionLedgerModel.countDocuments(match).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
  ]);

  const entries: RevenueReportRow[] = rows.map((row) => ({
    dealId: row.dealId,
    propertyId: row.propertyId,
    propertyTitle: row.property?.title ?? "Unavailable property",
    ownerDisplayName: row.owner?.displayName ?? "Unavailable Owner",
    currency: row.currency,
    rentCollectedAmountMinor: row.rentCollectedAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    confirmedAt: row.confirmedAt,
  }));

  return { entries, total };
}

export interface ClientOrOwnerReportRow {
  userId: Types.ObjectId;
  displayName: string;
  email: string;
  role: "CLIENT" | "HOUSE_OWNER";
  status: string;
  verificationStatus: string | null;
  createdAt: Date;
}

/** One row per new Client/Owner User whose `createdAt` is in range — no password or token fields ever selected. */
export async function listClientsAndOwnersReport(startAt: Date, endAt: Date, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const match = { role: { $in: ["CLIENT", "HOUSE_OWNER"] as const }, createdAt: { $gte: startAt, $lte: endAt } };
  const [rows, total] = await Promise.all([
    UserModel.find(match)
      .select("displayName email role status verificationStatus createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .maxTimeMS(AGGREGATION_MAX_TIME_MS)
      .lean()
      .exec(),
    UserModel.countDocuments(match).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
  ]);

  const users: ClientOrOwnerReportRow[] = rows.map((row) => ({
    userId: row._id,
    displayName: row.displayName,
    email: row.email,
    role: row.role as "CLIENT" | "HOUSE_OWNER",
    status: row.status,
    verificationStatus: row.verificationStatus,
    createdAt: row.createdAt,
  }));

  return { users, total };
}

export interface BookingDetailReportRow {
  dealId: Types.ObjectId;
  propertyId: Types.ObjectId;
  propertyTitle: string;
  propertyAddress: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  agentDisplayName: string | null;
  status: DealStatus;
  currency: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  visitedAt: Date | null;
  contactReleasedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
}

/** The booking row extended with property address, assigned Agent, and full lifecycle timestamps. */
export async function listBookingDetailsReport(startAt: Date, endAt: Date, page: number, limit: number) {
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
      contactReleasedAt: Date | null;
      completedAt: Date | null;
      cancelledAt: Date | null;
      cancellationReason: string | null;
      createdAt: Date;
      property: { title: string; address: string } | null;
      owner: { displayName: string } | null;
      client: { displayName: string } | null;
      visit: { visitedAt: Date | null; assignedAgentProfileId: Types.ObjectId | null } | null;
      agent: { displayName: string } | null;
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
            pipeline: [{ $project: { title: 1, address: 1 } }],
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
          $lookup: {
            from: VisitRequestModel.collection.name,
            localField: "successfulVisitId",
            foreignField: "_id",
            pipeline: [{ $project: { visitedAt: 1, assignedAgentProfileId: 1 } }],
            as: "visits",
          },
        },
        {
          $set: {
            property: { $arrayElemAt: ["$properties", 0] },
            owner: { $arrayElemAt: ["$owners", 0] },
            client: { $arrayElemAt: ["$clients", 0] },
            visit: { $arrayElemAt: ["$visits", 0] },
          },
        },
        {
          $lookup: {
            from: AgentProfileModel.collection.name,
            localField: "visit.assignedAgentProfileId",
            foreignField: "_id",
            pipeline: [{ $project: { displayName: 1 } }],
            as: "agents",
          },
        },
        { $set: { agent: { $arrayElemAt: ["$agents", 0] } } },
        { $unset: ["properties", "owners", "clients", "visits", "agents"] },
      ],
      { maxTimeMS: AGGREGATION_MAX_TIME_MS },
    ).exec(),
    DealModel.countDocuments(match).maxTimeMS(AGGREGATION_MAX_TIME_MS).exec(),
  ]);

  const bookings: BookingDetailReportRow[] = rows.map((row) => ({
    dealId: row._id,
    propertyId: row.propertyId,
    propertyTitle: row.property?.title ?? "Unavailable property",
    propertyAddress: row.property?.address ?? "Unavailable address",
    ownerDisplayName: row.owner?.displayName ?? "Unavailable Owner",
    clientDisplayName: row.client?.displayName ?? "Unavailable Client",
    agentDisplayName: row.agent?.displayName ?? null,
    status: row.status,
    currency: row.currency,
    agreedRentAmountMinor: row.agreedRentAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    visitedAt: row.visit?.visitedAt ?? null,
    contactReleasedAt: row.contactReleasedAt,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    cancellationReason: row.cancellationReason,
    createdAt: row.createdAt,
  }));

  return { bookings, total };
}
