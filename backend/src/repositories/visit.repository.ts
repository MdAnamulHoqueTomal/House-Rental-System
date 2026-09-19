import type { VisitStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { VisitRequestModel, type ParticipantVisitAvailability } from "../models/VisitRequest.js";
import { sessionOption, type ParticipantScope, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateVisitRequestInput {
  propertyId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  clientUserId: Types.ObjectId;
  requestedAt: Date;
  viewingSlotId?: Types.ObjectId | null;
  clientAvailability?: ParticipantVisitAvailability | null;
  ownerAvailability?: ParticipantVisitAvailability | null;
}

export function listActiveVisitsByViewingSlot(slotId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitRequestModel.find(
    { viewingSlotId: slotId, status: { $in: ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"] } },
    null,
    sessionOption(options),
  )
    .lean()
    .exec();
}

export async function createVisitRequest(input: CreateVisitRequestInput, options: RepositoryWriteOptions = {}) {
  const visit = new VisitRequestModel(input);
  await visit.save(sessionOption(options));
  return visit;
}

export function countClientVisitRequestsInRange(clientUserId: Types.ObjectId, start: Date, end: Date) {
  return VisitRequestModel.countDocuments({ clientUserId, requestedAt: { $gte: start, $lt: end } }).exec();
}

export function findVisitById(visitId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitRequestModel.findById(visitId, null, sessionOption(options)).lean().exec();
}

export function findVisitForParticipant(visitId: Types.ObjectId, scope: ParticipantScope) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };

  return VisitRequestModel.findOne({ _id: visitId, ...participantFilter })
    .lean()
    .exec();
}

export function listVisitsForParticipant(scope: ParticipantScope, limit = 50) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };

  return VisitRequestModel.find(participantFilter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}

export function countVisitsForParticipant(scope: ParticipantScope, statuses: VisitStatus[]) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };
  return VisitRequestModel.countDocuments({ ...participantFilter, status: { $in: statuses } }).exec();
}

export function countUpcomingVisitsForParticipant(scope: ParticipantScope, from: Date) {
  const participantFilter =
    scope.role === "HOUSE_OWNER" ? { ownerUserId: scope.userId } : { clientUserId: scope.userId };
  return VisitRequestModel.countDocuments({
    ...participantFilter,
    status: { $in: ["DATE_CONFIRMED", "AGENT_ASSIGNED"] },
    scheduledFor: { $gte: from },
  }).exec();
}

export function countVisitsByStatuses(statuses: VisitStatus[]) {
  return VisitRequestModel.countDocuments({ status: { $in: statuses } }).exec();
}

/** Finds lifecycle-active visit work that must be resolved before enforcement archives a property. */
export function findActiveVisitByProperty(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return VisitRequestModel.findOne(
    { propertyId, status: { $in: ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"] } },
    null,
    sessionOption(options),
  )
    .lean()
    .exec();
}

export function listVisitsForStaffQueue(status?: VisitStatus, limit = 50) {
  return VisitRequestModel.find(status ? { status } : {})
    .sort({ scheduledFor: 1, createdAt: 1, _id: 1 })
    .limit(limit)
    .lean()
    .exec();
}

export function listAgentAssignments(agentProfileId: Types.ObjectId, limit = 50) {
  return VisitRequestModel.find({ assignedAgentProfileId: agentProfileId })
    .sort({ scheduledFor: 1, _id: 1 })
    .limit(limit)
    .lean()
    .exec();
}

export function withdrawPendingVisit(
  visitId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  withdrawnAt: Date,
  releaseViewingSlotSeat: boolean,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, clientUserId, status: "PENDING" },
    {
      $set: {
        status: "WITHDRAWN",
        withdrawnAt,
        ...(releaseViewingSlotSeat ? { viewingSlotSeatReleasedAt: withdrawnAt } : {}),
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/** Records the requesting Client's non-authoritative booking intent exactly once for their own VISITED visit. */
export function recordVisitBookingIntent(
  visitId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  recordedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, clientUserId, status: "VISITED", clientBookingIntentAt: null },
    { $set: { clientBookingIntentAt: recordedAt } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/** Replaces one participant's pending availability only at the expected optimistic revision. */
export function updatePendingVisitAvailability(
  visitId: Types.ObjectId,
  participant: ParticipantScope,
  availability: ParticipantVisitAvailability,
  expectedRevision: number,
  options: RepositoryWriteOptions = {},
) {
  const participantFilter =
    participant.role === "HOUSE_OWNER" ? { ownerUserId: participant.userId } : { clientUserId: participant.userId };
  const availabilityField = participant.role === "HOUSE_OWNER" ? "ownerAvailability" : "clientAvailability";
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, status: "PENDING", availabilityRevision: expectedRevision, ...participantFilter },
    { $set: { [availabilityField]: availability }, $inc: { availabilityRevision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/** Records an accepted alternate-time proposal as one mutual availability window for both participants. */
export function updateVisitAvailabilityFromAcceptedProposal(
  visitId: Types.ObjectId,
  accepted: { timezone: string; startAt: Date; endAt: Date; updatedAt: Date },
  expectedRevision: number,
  options: RepositoryWriteOptions = {},
) {
  const availability: ParticipantVisitAvailability = {
    timezone: accepted.timezone,
    windows: [{ startAt: accepted.startAt, endAt: accepted.endAt }],
    updatedAt: accepted.updatedAt,
  };
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, status: "PENDING", availabilityRevision: expectedRevision },
    {
      $set: { clientAvailability: availability, ownerAvailability: availability },
      $inc: { availabilityRevision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

export function confirmPendingVisitDate(
  visitId: Types.ObjectId,
  scheduledFor: Date,
  scheduledUntil: Date,
  confirmedAt: Date,
  expectedAvailabilityRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    {
      _id: visitId,
      status: "PENDING",
      availabilityRevision: expectedAvailabilityRevision,
      "clientAvailability.windows": {
        $elemMatch: { startAt: { $lte: scheduledFor }, endAt: { $gte: scheduledUntil } },
      },
      "ownerAvailability.windows": { $elemMatch: { startAt: { $lte: scheduledFor }, endAt: { $gte: scheduledUntil } } },
    },
    { $set: { status: "DATE_CONFIRMED", scheduledFor, dateConfirmedAt: confirmedAt } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/**
 * Lets the visit's Client fix the schedule to a slot inside a window the Owner published.
 * The atomic filter requires the Owner window to contain the whole slot and the availability revision
 * to be unchanged, so a concurrent Owner edit can never leave a Client-confirmed time outside the
 * Owner's current offer. The Client's own availability is recorded as exactly the chosen slot.
 */
export function confirmPendingVisitDateByClient(
  visitId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  slot: { startAt: Date; endAt: Date; timezone: string },
  confirmedAt: Date,
  expectedAvailabilityRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    {
      _id: visitId,
      clientUserId,
      status: "PENDING",
      availabilityRevision: expectedAvailabilityRevision,
      "ownerAvailability.windows": { $elemMatch: { startAt: { $lte: slot.startAt }, endAt: { $gte: slot.endAt } } },
    },
    {
      $set: {
        status: "DATE_CONFIRMED",
        scheduledFor: slot.startAt,
        dateConfirmedAt: confirmedAt,
        clientAvailability: {
          timezone: slot.timezone,
          windows: [{ startAt: slot.startAt, endAt: slot.endAt }],
          updatedAt: confirmedAt,
        },
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

export function assignAgentToConfirmedVisit(
  visitId: Types.ObjectId,
  assignedAgentProfileId: Types.ObjectId,
  assignedAt: Date,
  expectedAssignmentRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    {
      _id: visitId,
      status: "DATE_CONFIRMED",
      ...(expectedAssignmentRevision === 0
        ? { $or: [{ assignmentRevision: 0 }, { assignmentRevision: { $exists: false } }] }
        : { assignmentRevision: expectedAssignmentRevision }),
    },
    {
      $set: {
        status: "AGENT_ASSIGNED",
        assignedAgentProfileId,
        agentAssignedAt: assignedAt,
      },
      $inc: { assignmentRevision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

export function reassignAgentBeforeVisit(
  visitId: Types.ObjectId,
  assignedAgentProfileId: Types.ObjectId,
  assignedAt: Date,
  expectedAssignmentRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    {
      _id: visitId,
      status: "AGENT_ASSIGNED",
      assignmentRevision: expectedAssignmentRevision,
      assignedAgentProfileId: { $ne: assignedAgentProfileId },
    },
    {
      $set: { assignedAgentProfileId, agentAssignedAt: assignedAt },
      $inc: { assignmentRevision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

export function markAssignedVisitVisited(
  visitId: Types.ObjectId,
  visitedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, status: "AGENT_ASSIGNED" },
    { $set: { status: "VISITED", visitedAt } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

export function recordVisitedOutcome(
  visitId: Types.ObjectId,
  outcome: Extract<VisitStatus, "DEAL_SUCCESSFUL" | "DEAL_FAILED">,
  recordedByUserId: Types.ObjectId,
  recordedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return VisitRequestModel.findOneAndUpdate(
    { _id: visitId, status: "VISITED" },
    {
      $set: {
        status: outcome,
        officialOutcome: outcome,
        outcomeRecordedByUserId: recordedByUserId,
        outcomeRecordedAt: recordedAt,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}
