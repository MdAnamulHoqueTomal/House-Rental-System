import {
  PLATFORM_POLICY,
  type UserRole,
  type VisitTimeProposalInputDto,
  type VisitTimeProposalResponseDto,
} from "@rental/contracts";
import { type ClientSession, Types } from "mongoose";

import { appendAuditLog } from "../repositories/audit.repository.js";
import { findActiveReservationByProperty } from "../repositories/deal.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import { lockActivePropertyForBooking } from "../repositories/property.repository.js";
import {
  acceptVisitTimeProposal,
  countVisitTimeProposalActions,
  createVisitTimeProposal,
  expirePendingVisitTimeProposal,
  findPendingVisitTimeProposal,
  findVisitTimeProposalById,
  listVisitTimeProposals,
  rejectVisitTimeProposal,
  supersedeVisitTimeProposal,
} from "../repositories/visit-time-proposal.repository.js";
import {
  findVisitById,
  findVisitForParticipant,
  updateVisitAvailabilityFromAcceptedProposal,
} from "../repositories/visit.repository.js";
import { attachAvailabilityCandidates } from "./visit.service.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";

type ParticipantRole = Extract<UserRole, "HOUSE_OWNER" | "CLIENT">;

interface ProposalActor {
  id: string;
  role: UserRole;
}

interface ProposalActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

/** Creates the initial negotiation proposal; only a visit participant may open negotiation while it is PENDING. */
export async function createProposal(
  actor: ProposalActor,
  visitId: string,
  input: VisitTimeProposalInputDto,
  meta: ProposalActionMeta,
) {
  const participant = requireParticipantRole(actor);
  const id = objectId(visitId);
  const current = await findVisitForParticipant(id, { userId: objectId(actor.id), role: participant });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.status !== "PENDING") throw proposalLocked();
  if ((current.availabilityRevision ?? 0) !== input.expectedVisitRevision) throw visitStale();

  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  const createdAt = new Date();
  const expiresAt = computeProposalExpiry(createdAt, startAt);
  if (expiresAt <= createdAt) throw proposalTooSoon();

  try {
    return await withTransaction(async (session) => {
      await requirePropertyAvailable(current.propertyId, session);
      await requireVisitStillPending(id, input.expectedVisitRevision, session);
      await expireStalePendingProposal(id, createdAt, session);
      const actionCount = await countVisitTimeProposalActions(id, { session });
      if (actionCount >= PLATFORM_POLICY.alternateTime.maximumActionsPerVisit) throw proposalLimitReached();

      const proposal = await createVisitTimeProposal(
        {
          visitRequestId: id,
          proposedByUserId: objectId(actor.id),
          proposedByRole: participant,
          startAt,
          endAt,
          timezone: input.timezone,
          expiresAt,
        },
        { session },
      );
      await auditProposal(
        actor,
        meta,
        "VISIT_TIME_PROPOSAL_CREATED",
        proposal.id,
        null,
        proposalAuditState(proposal),
        session,
      );
      await notifyOtherParticipant(
        current,
        participant,
        "New alternate visit time proposed",
        "A participant proposed an alternate visit time for your mediated visit.",
        session,
      );
      return proposal;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw proposalAlreadyPending();
    throw error;
  }
}

/** Applies ACCEPT, REJECT, or COUNTER to a current pending proposal the actor did not create. */
export async function respondToProposal(
  actor: ProposalActor,
  visitId: string,
  proposalId: string,
  input: VisitTimeProposalResponseDto,
  meta: ProposalActionMeta,
) {
  const participant = requireParticipantRole(actor);
  const id = objectId(visitId);
  const actorUserId = objectId(actor.id);
  const proposalObjectId = objectId(proposalId);
  const current = await findVisitForParticipant(id, { userId: actorUserId, role: participant });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.status !== "PENDING") throw proposalLocked();
  if ((current.availabilityRevision ?? 0) !== input.expectedVisitRevision) throw visitStale();

  const proposal = await findVisitTimeProposalById(proposalObjectId);
  if (!proposal || !proposal.visitRequestId.equals(id)) throw new HttpError(404, "NOT_FOUND", "Proposal not found.");
  if (proposal.proposedByUserId.equals(actorUserId)) throw selfActionForbidden();
  if (proposal.status !== "PENDING") throw proposalStale();
  if (proposal.revision !== input.expectedProposalRevision) throw proposalStale();

  const now = new Date();
  if (proposal.expiresAt <= now) {
    await expirePendingVisitTimeProposal(proposalObjectId, proposal.revision, now);
    throw proposalExpired();
  }

  return withTransaction(async (session) => {
    await requirePropertyAvailable(current.propertyId, session);
    await requireVisitStillPending(id, input.expectedVisitRevision, session);
    const actionCount = await countVisitTimeProposalActions(id, { session });
    if (actionCount >= PLATFORM_POLICY.alternateTime.maximumActionsPerVisit) throw proposalLimitReached();

    if (input.action === "ACCEPT") {
      const accepted = await acceptVisitTimeProposal(
        proposalObjectId,
        input.expectedProposalRevision,
        actorUserId,
        participant,
        now,
        { session },
      );
      if (!accepted) throw proposalStale();
      const visit = await updateVisitAvailabilityFromAcceptedProposal(
        id,
        { timezone: accepted.timezone, startAt: accepted.startAt, endAt: accepted.endAt, updatedAt: now },
        input.expectedVisitRevision,
        { session },
      );
      if (!visit) throw visitStale();
      await auditProposal(
        actor,
        meta,
        "VISIT_TIME_PROPOSAL_ACCEPTED",
        accepted.id,
        proposalAuditState(proposal),
        proposalAuditState(accepted),
        session,
      );
      await notifyOtherParticipant(
        current,
        participant,
        "Alternate visit time accepted",
        "The other participant accepted a proposed visit time. It is now available for staff confirmation.",
        session,
      );
      return { proposal: accepted, visit: attachAvailabilityCandidates(visit), createdProposal: null };
    }

    if (input.action === "REJECT") {
      const rejected = await rejectVisitTimeProposal(
        proposalObjectId,
        input.expectedProposalRevision,
        actorUserId,
        participant,
        now,
        input.reason,
        { session },
      );
      if (!rejected) throw proposalStale();
      await auditProposal(
        actor,
        meta,
        "VISIT_TIME_PROPOSAL_REJECTED",
        rejected.id,
        proposalAuditState(proposal),
        proposalAuditState(rejected),
        session,
      );
      await notifyOtherParticipant(
        current,
        participant,
        "Alternate visit time rejected",
        "The other participant rejected a proposed visit time.",
        session,
      );
      return { proposal: rejected, visit: attachAvailabilityCandidates(current), createdProposal: null };
    }

    const counterStartAt = new Date(input.proposal.startAt);
    const counterEndAt = new Date(input.proposal.endAt);
    const counterExpiresAt = computeProposalExpiry(now, counterStartAt);
    if (counterExpiresAt <= now) throw proposalTooSoon();

    const superseded = await supersedeVisitTimeProposal(
      proposalObjectId,
      input.expectedProposalRevision,
      actorUserId,
      participant,
      now,
      input.reason,
      { session },
    );
    if (!superseded) throw proposalStale();
    const created = await createVisitTimeProposal(
      {
        visitRequestId: id,
        parentProposalId: proposalObjectId,
        proposedByUserId: actorUserId,
        proposedByRole: participant,
        startAt: counterStartAt,
        endAt: counterEndAt,
        timezone: input.proposal.timezone,
        expiresAt: counterExpiresAt,
      },
      { session },
    );
    await auditProposal(
      actor,
      meta,
      "VISIT_TIME_PROPOSAL_COUNTERED",
      superseded.id,
      proposalAuditState(proposal),
      { ...proposalAuditState(superseded), counterProposalId: created.id },
      session,
    );
    await notifyOtherParticipant(
      current,
      participant,
      "Alternate visit time countered",
      "The other participant proposed a different alternate visit time.",
      session,
    );
    return { proposal: superseded, visit: attachAvailabilityCandidates(current), createdProposal: created };
  });
}

/** Lists the full negotiation history for a visit; participant access only. */
export async function listProposalsForVisit(actor: ProposalActor, visitId: string) {
  const participant = requireParticipantRole(actor);
  const id = objectId(visitId);
  const current = await findVisitForParticipant(id, { userId: objectId(actor.id), role: participant });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  return listVisitTimeProposals(id);
}

async function requirePropertyAvailable(propertyId: Types.ObjectId, session: ClientSession) {
  const property = await lockActivePropertyForBooking(propertyId, { session });
  if (!property || (await findActiveReservationByProperty(propertyId, { session }))) {
    throw new HttpError(409, "PROPERTY_UNAVAILABLE", "This property is no longer available for visit requests.");
  }
}

async function requireVisitStillPending(
  visitId: Types.ObjectId,
  expectedVisitRevision: number,
  session: ClientSession,
) {
  const visit = await findVisitById(visitId, { session });
  if (!visit || visit.status !== "PENDING") throw proposalLocked();
  if ((visit.availabilityRevision ?? 0) !== expectedVisitRevision) throw visitStale();
}

async function expireStalePendingProposal(visitRequestId: Types.ObjectId, now: Date, session: ClientSession) {
  const pending = await findPendingVisitTimeProposal(visitRequestId, { session });
  if (pending && pending.expiresAt <= now) {
    await expirePendingVisitTimeProposal(pending._id, pending.revision, now, { session });
  }
}

function computeProposalExpiry(createdAt: Date, startAt: Date) {
  const byAge = createdAt.getTime() + PLATFORM_POLICY.alternateTime.maximumPendingHours * 3_600_000;
  const byLeadTime = startAt.getTime() - PLATFORM_POLICY.alternateTime.responseCutoffHoursBeforeStart * 3_600_000;
  return new Date(Math.min(byAge, byLeadTime));
}

function requireParticipantRole(actor: ProposalActor): ParticipantRole {
  if (actor.role !== "CLIENT" && actor.role !== "HOUSE_OWNER") {
    throw new HttpError(403, "FORBIDDEN", "Only visit participants can negotiate an alternate time.");
  }
  return actor.role;
}

function proposalAuditState(proposal: {
  status: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  revision: number;
}) {
  return {
    status: proposal.status,
    startAt: proposal.startAt,
    endAt: proposal.endAt,
    timezone: proposal.timezone,
    revision: proposal.revision,
  };
}

async function auditProposal(
  actor: ProposalActor,
  meta: ProposalActionMeta,
  action: string,
  targetId: string,
  safeBefore: Record<string, unknown> | null,
  safeAfter: Record<string, unknown>,
  session: ClientSession,
) {
  await appendAuditLog(
    {
      actorUserId: objectId(actor.id),
      actorRole: actor.role,
      action,
      targetType: "VisitTimeProposal",
      targetId,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason: "Visit participant negotiated an alternate visit time.",
      safeBefore,
      safeAfter,
    },
    { session },
  );
}

async function notifyOtherParticipant(
  visit: { ownerUserId: Types.ObjectId; clientUserId: Types.ObjectId },
  actingRole: ParticipantRole,
  title: string,
  body: string,
  session: ClientSession,
) {
  const recipientUserId = actingRole === "CLIENT" ? visit.ownerUserId : visit.clientUserId;
  await createNotification({ recipientUserId, type: "VISIT", title, body, route: "/my-visits" }, { session });
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

function isDuplicateKeyError(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11_000;
}

function proposalLocked() {
  return new HttpError(
    409,
    "VISIT_TIME_PROPOSAL_LOCKED",
    "Alternate-time negotiation is only available while the visit is pending confirmation.",
  );
}

function proposalAlreadyPending() {
  return new HttpError(
    409,
    "VISIT_TIME_PROPOSAL_ALREADY_PENDING",
    "This visit already has a pending alternate-time proposal.",
  );
}

function proposalStale() {
  return new HttpError(409, "VISIT_TIME_PROPOSAL_STALE", "This proposal changed. Refresh and try again.");
}

function proposalExpired() {
  return new HttpError(409, "VISIT_TIME_PROPOSAL_EXPIRED", "This proposal has expired.");
}

function proposalLimitReached() {
  return new HttpError(
    409,
    "VISIT_TIME_PROPOSAL_LIMIT_REACHED",
    "This visit has reached its maximum number of alternate-time actions.",
  );
}

function proposalTooSoon() {
  return new HttpError(
    400,
    "VISIT_TIME_PROPOSAL_TOO_SOON",
    "Proposed visit times must allow at least the required response window before they start.",
  );
}

function selfActionForbidden() {
  return new HttpError(403, "VISIT_TIME_PROPOSAL_SELF_ACTION", "You cannot respond to your own proposal.");
}

function visitStale() {
  return new HttpError(
    409,
    "VISIT_AVAILABILITY_STALE",
    "Visit availability changed. Refresh the visit before trying again.",
  );
}
