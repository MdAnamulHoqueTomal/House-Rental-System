import type { Types } from "mongoose";

import { VisitTimeProposalModel, type VisitTimeProposalParticipantRole } from "../models/VisitTimeProposal.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateVisitTimeProposalInput {
  visitRequestId: Types.ObjectId;
  parentProposalId?: Types.ObjectId | null;
  proposedByUserId: Types.ObjectId;
  proposedByRole: VisitTimeProposalParticipantRole;
  startAt: Date;
  endAt: Date;
  timezone: string;
  expiresAt: Date;
}

export function createVisitTimeProposal(input: CreateVisitTimeProposalInput, options: RepositoryWriteOptions = {}) {
  const document = new VisitTimeProposalModel({
    visitRequestId: input.visitRequestId,
    parentProposalId: input.parentProposalId ?? null,
    proposedByUserId: input.proposedByUserId,
    proposedByRole: input.proposedByRole,
    startAt: input.startAt,
    endAt: input.endAt,
    timezone: input.timezone,
    expiresAt: input.expiresAt,
  });
  return document.save(sessionOption(options));
}

export function findVisitTimeProposalById(proposalId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitTimeProposalModel.findById(proposalId, null, sessionOption(options)).exec();
}

export function findPendingVisitTimeProposal(visitRequestId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitTimeProposalModel.findOne({ visitRequestId, status: "PENDING" }, null, sessionOption(options)).exec();
}

export function listVisitTimeProposals(visitRequestId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitTimeProposalModel.find({ visitRequestId }, null, sessionOption(options))
    .sort({ createdAt: 1, _id: 1 })
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

/** Counts negotiation actions already spent: one per created proposal, plus one per terminal accept/reject response. */
export async function countVisitTimeProposalActions(
  visitRequestId: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  const [createdCount, resolvedCount] = await Promise.all([
    VisitTimeProposalModel.countDocuments({ visitRequestId }, sessionOption(options)).exec(),
    VisitTimeProposalModel.countDocuments(
      { visitRequestId, status: { $in: ["ACCEPTED", "REJECTED"] } },
      sessionOption(options),
    ).exec(),
  ]);
  return createdCount + resolvedCount;
}

/** Transitions a still-current pending proposal to EXPIRED once its computed expiry instant has passed. */
export function expirePendingVisitTimeProposal(
  proposalId: Types.ObjectId,
  expectedRevision: number,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return VisitTimeProposalModel.findOneAndUpdate(
    { _id: proposalId, status: "PENDING", revision: expectedRevision, expiresAt: { $lte: now } },
    { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function acceptVisitTimeProposal(
  proposalId: Types.ObjectId,
  expectedRevision: number,
  respondingUserId: Types.ObjectId,
  respondingRole: VisitTimeProposalParticipantRole,
  respondedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return VisitTimeProposalModel.findOneAndUpdate(
    { _id: proposalId, status: "PENDING", revision: expectedRevision, proposedByUserId: { $ne: respondingUserId } },
    {
      $set: { status: "ACCEPTED", respondingUserId, respondingRole, respondedAt },
      $inc: { revision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function rejectVisitTimeProposal(
  proposalId: Types.ObjectId,
  expectedRevision: number,
  respondingUserId: Types.ObjectId,
  respondingRole: VisitTimeProposalParticipantRole,
  respondedAt: Date,
  reason: string,
  options: RepositoryWriteOptions = {},
) {
  return VisitTimeProposalModel.findOneAndUpdate(
    { _id: proposalId, status: "PENDING", revision: expectedRevision, proposedByUserId: { $ne: respondingUserId } },
    {
      $set: { status: "REJECTED", respondingUserId, respondingRole, respondedAt, responseReason: reason },
      $inc: { revision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function supersedeVisitTimeProposal(
  proposalId: Types.ObjectId,
  expectedRevision: number,
  respondingUserId: Types.ObjectId,
  respondingRole: VisitTimeProposalParticipantRole,
  respondedAt: Date,
  reason: string,
  options: RepositoryWriteOptions = {},
) {
  return VisitTimeProposalModel.findOneAndUpdate(
    { _id: proposalId, status: "PENDING", revision: expectedRevision, proposedByUserId: { $ne: respondingUserId } },
    {
      $set: { status: "SUPERSEDED", respondingUserId, respondingRole, respondedAt, responseReason: reason },
      $inc: { revision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}
