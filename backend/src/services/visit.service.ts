import type { UserRole, VisitAvailabilityUpdateDto, VisitStatus } from "@rental/contracts";
import { type ClientSession, Types } from "mongoose";

import { findAssignableAgentById, listAssignableAgents } from "../repositories/agent.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { ensureClientVisitQuota, reserveClientVisitSlot } from "../repositories/client-visit-quota.repository.js";
import {
  createDeal,
  findActiveReservationByProperty,
  listActiveReservationPropertyIds,
  listDealStatusesBySuccessfulVisit,
} from "../repositories/deal.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import { lockActivePropertyForBooking, pausePropertyForReservation } from "../repositories/property.repository.js";
import { findCurrentSystemSetting } from "../repositories/setting.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import {
  assignAgentToConfirmedVisit,
  confirmPendingVisitDate,
  confirmPendingVisitDateByClient,
  countClientVisitRequestsInRange,
  createVisitRequest,
  findVisitById,
  findVisitForParticipant,
  listVisitsForParticipant,
  listVisitsForStaffQueue,
  markAssignedVisitVisited,
  reassignAgentBeforeVisit,
  recordVisitBookingIntent,
  recordVisitedOutcome,
  updatePendingVisitAvailability,
  withdrawPendingVisit,
} from "../repositories/visit.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";
import {
  computeVisitCandidates,
  normalizeVisitAvailability,
  VISIT_MINIMUM_LEAD_HOURS,
  VISIT_SCHEDULING_HORIZON_DAYS,
  VISIT_SLOT_MINUTES,
} from "../utils/visit-availability.js";
import {
  findPropertyViewingSlotById,
  hasFutureOpenPropertyViewingSlot,
  releasePropertyViewingSlotSeat,
  reservePropertyViewingSlot,
} from "../repositories/viewing-slot.repository.js";

const DEFAULT_CLIENT_MONTHLY_VISIT_LIMIT = 10;
const DEFAULT_COMMISSION_RATE_BPS = 1_000;

interface VisitActor {
  id: string;
  role: UserRole;
}

interface VisitActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

interface SuccessfulOutcomeInput {
  outcome: "DEAL_SUCCESSFUL";
  reason: string;
  agreedRentAmountMinor: number;
}

interface FailedOutcomeInput {
  outcome: "DEAL_FAILED";
  reason: string;
}

/** Creates one transaction-safe visit request for an approved Client and available property. */
export async function requestPropertyVisit(
  actor: VisitActor,
  input: { propertyId: string; slotId?: string; expectedSlotRevision?: number },
  meta: VisitActionMeta,
) {
  if (actor.role !== "CLIENT") throw new HttpError(403, "FORBIDDEN", "Only Clients can request property visits.");
  const clientUserId = objectId(actor.id);
  const propertyObjectId = objectId(input.propertyId);
  const client = await findUserById(clientUserId);
  if (!client || client.verificationStatus !== "APPROVED") {
    throw new HttpError(403, "VERIFICATION_REQUIRED", "Approved Client verification is required.");
  }

  const requestedAt = new Date();
  const { monthKey, start, end } = utcMonthWindow(requestedAt);
  const setting = await findCurrentSystemSetting("CLIENT_MONTHLY_VISIT_LIMIT");
  const limit = numericSetting(setting?.value, DEFAULT_CLIENT_MONTHLY_VISIT_LIMIT);
  const existingCount = await countClientVisitRequestsInRange(clientUserId, start, end);
  await ensureClientVisitQuota(clientUserId, monthKey, existingCount);

  try {
    return await withTransaction(async (session) => {
      const property = await lockActivePropertyForBooking(propertyObjectId, { session });
      if (!property) throw propertyUnavailable();
      if (await findActiveReservationByProperty(propertyObjectId, { session })) throw propertyUnavailable();

      let viewingSlotId: Types.ObjectId | undefined;
      let selectedSlotAvailability:
        | {
            timezone: string;
            windows: [{ startAt: Date; endAt: Date }];
            updatedAt: Date;
          }
        | undefined;
      if (input.slotId !== undefined && input.expectedSlotRevision !== undefined) {
        viewingSlotId = objectId(input.slotId);
        const reservedSlot = await reservePropertyViewingSlot(
          viewingSlotId,
          propertyObjectId,
          input.expectedSlotRevision,
          requestedAt,
          { session },
        );
        if (!reservedSlot) {
          const currentSlot = await findPropertyViewingSlotById(viewingSlotId, { session });
          if (
            currentSlot?.propertyId.equals(propertyObjectId) &&
            currentSlot.status === "OPEN" &&
            currentSlot.startAt > requestedAt &&
            currentSlot.reservedCount >= currentSlot.capacity
          ) {
            throw new HttpError(409, "VIEWING_SLOT_FULL", "This viewing slot has reached its client capacity.");
          }
          throw new HttpError(409, "VIEWING_SLOT_UNAVAILABLE", "This viewing slot changed or is no longer available.");
        }
        selectedSlotAvailability = {
          timezone: reservedSlot.timezone,
          windows: [{ startAt: reservedSlot.startAt, endAt: reservedSlot.endAt }],
          updatedAt: requestedAt,
        };
      } else if (await hasFutureOpenPropertyViewingSlot(propertyObjectId, requestedAt, { session })) {
        throw new HttpError(400, "VIEWING_SLOT_REQUIRED", "Select an available viewing slot for this property.");
      }

      const slotReserved = await reserveClientVisitSlot(clientUserId, monthKey, limit, { session });
      if (!slotReserved) {
        throw new HttpError(429, "VISIT_LIMIT_REACHED", "Your monthly visit-request limit has been reached.");
      }

      const visit = await createVisitRequest(
        {
          propertyId: propertyObjectId,
          ownerUserId: property.ownerUserId,
          clientUserId,
          requestedAt,
          ...(viewingSlotId ? { viewingSlotId } : {}),
          ...(selectedSlotAvailability
            ? { clientAvailability: selectedSlotAvailability, ownerAvailability: selectedSlotAvailability }
            : {}),
        },
        { session },
      );
      await auditTransition(
        actor,
        meta,
        "VISIT_REQUESTED",
        visit.id,
        "Client requested a mediated property visit.",
        null,
        { status: visit.status, propertyId: input.propertyId, viewingSlotId: input.slotId ?? null },
        session,
      );
      await createNotification(
        {
          recipientUserId: property.ownerUserId,
          type: "VISIT",
          title: "New visit request",
          body: "A verified Client requested a mediated visit for one of your properties.",
          route: "/my-visits",
        },
        { session },
      );
      return visit;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, "VISIT_ALREADY_ACTIVE", "You already have an active visit request for this property.");
    }
    throw error;
  }
}

/** Lists visits belonging to the authenticated Client or House Owner only. */
export async function listParticipantVisits(actor: VisitActor) {
  if (actor.role !== "CLIENT" && actor.role !== "HOUSE_OWNER") {
    throw new HttpError(403, "FORBIDDEN", "Participant visit access is required.");
  }
  return addVisitComputedState(await listVisitsForParticipant({ userId: objectId(actor.id), role: actor.role }));
}

/** Returns a bounded operational queue after route-level permission enforcement. */
export async function listStaffVisits(status?: VisitStatus) {
  return addVisitComputedState(await listVisitsForStaffQueue(status));
}

/** Returns assignment-safe Agent identity after route-level AGENT_ASSIGNMENT enforcement. */
export function listAssignableVisitAgents() {
  return listAssignableAgents();
}

/** Allows only the owning Client to withdraw a still-pending request. */
export async function withdrawVisit(actor: VisitActor, visitId: string, meta: VisitActionMeta) {
  if (actor.role !== "CLIENT") throw new HttpError(403, "FORBIDDEN", "Only Clients can withdraw visit requests.");
  const id = objectId(visitId);
  const clientUserId = objectId(actor.id);
  const current = await findVisitForParticipant(id, { userId: clientUserId, role: "CLIENT" });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.status !== "PENDING") {
    throw new HttpError(409, "VISIT_NOT_WITHDRAWABLE", "Only a pending visit request can be withdrawn.");
  }
  return withTransaction(async (session) => {
    const withdrawnAt = new Date();
    const linkedSlot = current.viewingSlotId
      ? await findPropertyViewingSlotById(current.viewingSlotId, { session })
      : null;
    const releasesViewingSlotSeat = Boolean(
      linkedSlot && !current.viewingSlotSeatReleasedAt && linkedSlot.startAt > withdrawnAt,
    );
    const visit = await withdrawPendingVisit(id, clientUserId, withdrawnAt, releasesViewingSlotSeat, { session });
    if (!visit) throw transitionConflict();
    if (releasesViewingSlotSeat && current.viewingSlotId) {
      const released = await releasePropertyViewingSlotSeat(current.viewingSlotId, { session });
      if (!released) throw new HttpError(409, "VIEWING_SLOT_RELEASE_CONFLICT", "Viewing-slot capacity changed.");
    }
    await auditTransition(
      actor,
      meta,
      "VISIT_WITHDRAWN",
      visitId,
      "Client withdrew a pending visit request.",
      { status: current.status },
      { status: visit.status },
      session,
    );
    await createNotification(
      {
        recipientUserId: current.ownerUserId,
        type: "VISIT",
        title: "Visit request withdrawn",
        body: "A Client withdrew a pending mediated visit request.",
        route: "/my-visits",
      },
      { session },
    );
    return visit;
  });
}

/**
 * Records the requesting Client's non-authoritative interest in booking after their visit occurred.
 * This is auditable workflow input only — it never creates a Deal, mutates Property availability, or
 * bypasses the authorized `DEAL_FINALIZATION` outcome-recording command.
 */
export async function recordClientBookingIntent(actor: VisitActor, visitId: string, meta: VisitActionMeta) {
  if (actor.role !== "CLIENT") throw new HttpError(403, "FORBIDDEN", "Only Clients can record booking intent.");
  const id = objectId(visitId);
  const clientUserId = objectId(actor.id);
  const current = await findVisitForParticipant(id, { userId: clientUserId, role: "CLIENT" });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.clientBookingIntentAt) return attachAvailabilityCandidates(current);
  if (current.status !== "VISITED") {
    throw new HttpError(
      409,
      "VISIT_BOOKING_INTENT_LOCKED",
      "Booking intent can be recorded only after the visit occurred and before an outcome is recorded.",
    );
  }

  return withTransaction(async (session) => {
    const recordedAt = new Date();
    const visit = await recordVisitBookingIntent(id, clientUserId, recordedAt, { session });
    if (!visit) {
      const latest = await findVisitById(id, { session });
      if (latest?.clientBookingIntentAt) return attachAvailabilityCandidates(latest);
      throw transitionConflict();
    }
    await auditTransition(
      actor,
      meta,
      "VISIT_BOOKING_INTENT_RECORDED",
      visitId,
      "Client recorded non-authoritative booking intent after the visit occurred.",
      { status: current.status, clientBookingIntentAt: null },
      { status: visit.status, clientBookingIntentAt: visit.clientBookingIntentAt },
      session,
    );
    await createNotification(
      {
        recipientUserId: current.ownerUserId,
        type: "VISIT",
        title: "Client wants to book",
        body: "A Client recorded interest in booking after their visit. Staff review is still required.",
        route: "/my-visits",
      },
      { session },
    );
    return attachAvailabilityCandidates(visit);
  });
}

/** Replaces the authenticated participant's availability through an optimistic, audited write. */
export async function updateVisitAvailability(
  actor: VisitActor,
  visitId: string,
  input: VisitAvailabilityUpdateDto,
  meta: VisitActionMeta,
) {
  if (actor.role !== "CLIENT" && actor.role !== "HOUSE_OWNER") {
    throw new HttpError(403, "FORBIDDEN", "Only visit participants can update availability.");
  }
  const id = objectId(visitId);
  const participant = { userId: objectId(actor.id), role: actor.role } as const;
  const current = await findVisitForParticipant(id, participant);
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.status !== "PENDING") {
    throw new HttpError(409, "VISIT_AVAILABILITY_LOCKED", "Availability can change only while a visit is pending.");
  }
  if (current.viewingSlotId) {
    throw new HttpError(
      409,
      "VIEWING_SLOT_SELECTION_LOCKED",
      "Withdraw this request before choosing a different viewing time.",
    );
  }
  if ((current.availabilityRevision ?? 0) !== input.expectedRevision) throw availabilityStale();
  const availability = normalizeVisitAvailability(input);
  const previousCandidates = computeVisitCandidates(current.clientAvailability, current.ownerAvailability);

  return withTransaction(async (session) => {
    const visit = await updatePendingVisitAvailability(id, participant, availability, input.expectedRevision, {
      session,
    });
    if (!visit) throw availabilityStale();
    const nextCandidates = computeVisitCandidates(visit.clientAvailability, visit.ownerAvailability);
    await auditTransition(
      actor,
      meta,
      "VISIT_AVAILABILITY_UPDATED",
      visitId,
      `${actor.role === "CLIENT" ? "Client" : "House Owner"} updated visit availability.`,
      {
        availabilityRevision: current.availabilityRevision ?? 0,
        candidateCount: previousCandidates.candidates.length,
      },
      {
        availabilityRevision: visit.availabilityRevision,
        timezone: availability.timezone,
        windowCount: availability.windows.length,
        candidateCount: nextCandidates.candidates.length,
      },
      session,
    );
    const recipientUserId = actor.role === "CLIENT" ? current.ownerUserId : current.clientUserId;
    const overlapChanged = previousCandidates.candidates.length > 0 !== nextCandidates.candidates.length > 0;
    await createNotification(
      {
        recipientUserId,
        type: "VISIT",
        title: "Visit availability updated",
        body: overlapChanged
          ? nextCandidates.candidates.length > 0
            ? "New mutual visit times are available for staff confirmation."
            : "The updated availability no longer contains a mutual visit time."
          : "The other participant updated availability for this pending visit.",
        route: "/my-visits",
      },
      { session },
    );
    return attachAvailabilityCandidates(visit);
  });
}

/** Confirms only a current 30-minute candidate accepted through both participants' availability. */
export async function confirmVisitDate(
  actor: VisitActor,
  visitId: string,
  input: { scheduledFor: string; expectedAvailabilityRevision: number; reason: string },
  meta: VisitActionMeta,
) {
  const scheduledFor = new Date(input.scheduledFor);
  return attachAvailabilityCandidates(
    await advanceAvailableVisit(
      actor,
      visitId,
      meta,
      "VISIT_DATE_CONFIRMED",
      input.reason,
      async (id, session, current) => {
        if ((current.availabilityRevision ?? 0) !== input.expectedAvailabilityRevision) throw availabilityStale();
        if (!current.clientAvailability || !current.ownerAvailability) {
          throw new HttpError(
            409,
            "VISIT_AVAILABILITY_REQUIRED",
            "Both Client and House Owner must submit availability before confirmation.",
          );
        }
        const now = new Date();
        const candidate = computeVisitCandidates(
          current.clientAvailability,
          current.ownerAvailability,
          now,
        ).candidates.find((slot) => slot.startAt.getTime() === scheduledFor.getTime());
        if (!candidate) {
          throw new HttpError(
            409,
            "VISIT_TIME_NOT_MUTUAL",
            "Choose a current mutually available visit time and refresh if availability changed.",
          );
        }
        return confirmPendingVisitDate(id, scheduledFor, candidate.endAt, now, input.expectedAvailabilityRevision, {
          session,
        });
      },
      {
        title: "Visit date confirmed",
        body: "Platform staff confirmed the date for your mediated property visit.",
      },
    ),
  );
}

/**
 * Lets the Client fix the visit schedule by confirming one slot inside a window the House Owner
 * published. Staff still assign the field Agent afterwards; this only removes the need for staff to
 * pick the time when the Owner has already offered one.
 */
export async function confirmVisitTimeAsClient(
  actor: VisitActor,
  visitId: string,
  input: { scheduledFor: string; expectedAvailabilityRevision: number },
  meta: VisitActionMeta,
) {
  if (actor.role !== "CLIENT")
    throw new HttpError(403, "FORBIDDEN", "Only the Client can confirm an offered visit time.");
  const id = objectId(visitId);
  const clientUserId = objectId(actor.id);
  const current = await findVisitForParticipant(id, { userId: clientUserId, role: "CLIENT" });
  if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
  if (current.status !== "PENDING") throw transitionConflict();
  if ((current.availabilityRevision ?? 0) !== input.expectedAvailabilityRevision) throw availabilityStale();
  const ownerAvailability = current.ownerAvailability;
  if (!ownerAvailability || ownerAvailability.windows.length === 0) {
    throw new HttpError(
      409,
      "VISIT_OWNER_AVAILABILITY_REQUIRED",
      "The House Owner has not shared any available visit times yet.",
    );
  }

  const startAt = new Date(input.scheduledFor);
  const endAt = new Date(startAt.getTime() + VISIT_SLOT_MINUTES * 60_000);
  const now = new Date();
  if (startAt.getTime() < now.getTime() + VISIT_MINIMUM_LEAD_HOURS * 3_600_000) {
    throw new HttpError(
      400,
      "VISIT_AVAILABILITY_INVALID",
      `A visit must start at least ${VISIT_MINIMUM_LEAD_HOURS} hours from now.`,
    );
  }
  if (endAt.getTime() > now.getTime() + VISIT_SCHEDULING_HORIZON_DAYS * 24 * 3_600_000) {
    throw new HttpError(
      400,
      "VISIT_AVAILABILITY_INVALID",
      `A visit must end within the ${VISIT_SCHEDULING_HORIZON_DAYS}-day scheduling horizon.`,
    );
  }
  if (!ownerAvailability.windows.some((window) => window.startAt <= startAt && window.endAt >= endAt)) {
    throw new HttpError(409, "VISIT_TIME_NOT_OFFERED", "Choose a time inside the availability the House Owner shared.");
  }

  return attachAvailabilityCandidates(
    await advanceAvailableVisit(
      actor,
      visitId,
      meta,
      "VISIT_DATE_CONFIRMED_BY_CLIENT",
      "Client confirmed a time offered by the House Owner.",
      (visitObjectId, session) =>
        confirmPendingVisitDateByClient(
          visitObjectId,
          clientUserId,
          { startAt, endAt, timezone: ownerAvailability.timezone },
          now,
          input.expectedAvailabilityRevision,
          { session },
        ),
      {
        title: "Visit date confirmed",
        body: "The Client confirmed a visit time from the House Owner's availability. Platform staff will assign a field Agent.",
      },
      (before) => ({
        before: { status: before.status, availabilityRevision: before.availabilityRevision ?? 0 },
        after: { status: "DATE_CONFIRMED", scheduledFor: startAt.toISOString() },
      }),
    ),
  );
}

/** Assigns one currently active and available Agent to a date-confirmed visit. */
export async function assignVisitAgent(
  actor: VisitActor,
  visitId: string,
  input: { agentProfileId: string; expectedAssignmentRevision: number; reason: string },
  meta: VisitActionMeta,
) {
  const agentProfileId = objectId(input.agentProfileId);
  return advanceAvailableVisit(
    actor,
    visitId,
    meta,
    "VISIT_AGENT_ASSIGNED",
    input.reason,
    async (id, session) => {
      const agent = await findAssignableAgentById(agentProfileId, { session });
      if (!agent) {
        throw new HttpError(409, "AGENT_NOT_ASSIGNABLE", "The selected Agent is not available for assignment.");
      }
      return assignAgentToConfirmedVisit(id, agentProfileId, new Date(), input.expectedAssignmentRevision, {
        session,
      });
    },
    {
      title: "Field Agent assigned",
      body: "Platform staff assigned a field Agent to the confirmed visit.",
    },
    (_current, next) => ({
      before: { status: "DATE_CONFIRMED", assignmentRevision: input.expectedAssignmentRevision },
      after: {
        status: (next as { status?: string }).status ?? "AGENT_ASSIGNED",
        assignedAgentProfileId: input.agentProfileId,
        assignmentRevision: input.expectedAssignmentRevision + 1,
      },
    }),
  );
}

/** Reassigns a confirmed visit before attendance using optimistic concurrency and full audit history. */
export async function reassignVisitAgent(
  actor: VisitActor,
  visitId: string,
  input: { agentProfileId: string; expectedAssignmentRevision: number; reason: string },
  meta: VisitActionMeta,
) {
  const agentProfileId = objectId(input.agentProfileId);
  return advanceAvailableVisit(
    actor,
    visitId,
    meta,
    "VISIT_AGENT_REASSIGNED",
    input.reason,
    async (id, session) => {
      const agent = await findAssignableAgentById(agentProfileId, { session });
      if (!agent) {
        throw new HttpError(409, "AGENT_NOT_ASSIGNABLE", "The selected Agent is not available for assignment.");
      }
      return reassignAgentBeforeVisit(id, agentProfileId, new Date(), input.expectedAssignmentRevision, { session });
    },
    {
      title: "Field Agent reassigned",
      body: "Platform staff changed the field Agent for the confirmed visit.",
    },
    (current, next) => ({
      before: {
        status: current.status,
        assignedAgentProfileId: current.assignedAgentProfileId ? String(current.assignedAgentProfileId) : null,
        assignmentRevision: current.assignmentRevision,
      },
      after: {
        status: (next as { status?: string }).status ?? "AGENT_ASSIGNED",
        assignedAgentProfileId: input.agentProfileId,
        assignmentRevision: input.expectedAssignmentRevision + 1,
      },
    }),
  );
}

/** Records attendance only after an Agent has been assigned. */
export function markVisitVisited(actor: VisitActor, visitId: string, reason: string, meta: VisitActionMeta) {
  return advanceAvailableVisit(
    actor,
    visitId,
    meta,
    "VISIT_MARKED_VISITED",
    reason,
    (id, session) => markAssignedVisitVisited(id, new Date(), { session }),
    {
      title: "Visit attendance confirmed",
      body: "Platform staff recorded that the mediated property visit occurred.",
    },
  );
}

/** Records the official outcome and atomically creates the sole payable Deal on success. */
export async function recordOfficialVisitOutcome(
  actor: VisitActor,
  visitId: string,
  input: SuccessfulOutcomeInput | FailedOutcomeInput,
  meta: VisitActionMeta,
) {
  const id = objectId(visitId);
  const actorUserId = objectId(actor.id);

  try {
    return await withTransaction(async (session) => {
      const current = await findVisitById(id, { session });
      if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
      if (current.status !== "VISITED") throw transitionConflict();

      let deal = null;
      if (input.outcome === "DEAL_SUCCESSFUL") {
        const property = await lockActivePropertyForBooking(current.propertyId, { session });
        if (!property) throw propertyUnavailable();
        if (await findActiveReservationByProperty(current.propertyId, { session })) throw propertyAlreadyBooked();
        const setting = await findCurrentSystemSetting("COMMISSION_RATE_BPS", { session });
        const commissionRateBps = numericSetting(setting?.value, DEFAULT_COMMISSION_RATE_BPS);
        const commissionRuleVersion = setting?.version ?? 1;
        const commissionAmountMinor = Math.floor((input.agreedRentAmountMinor * commissionRateBps) / 10_000);
        deal = await createDeal(
          {
            propertyId: current.propertyId,
            ownerUserId: current.ownerUserId,
            clientUserId: current.clientUserId,
            successfulVisitId: current._id,
            status: "AWAITING_PAYMENT",
            currency: "BDT",
            agreedRentAmountMinor: input.agreedRentAmountMinor,
            commissionRuleVersion,
            commissionRateBps,
            commissionAmountMinor,
            ownerPayoutAmountMinor: input.agreedRentAmountMinor - commissionAmountMinor,
          },
          { session },
        );
        const paused = await pausePropertyForReservation(current.propertyId, property.bookingRevision, { session });
        if (!paused) throw propertyAlreadyBooked();
      }

      const recordedAt = new Date();
      const visit = await recordVisitedOutcome(id, input.outcome, actorUserId, recordedAt, { session });
      if (!visit) throw transitionConflict();
      await auditTransition(
        actor,
        meta,
        "VISIT_OUTCOME_RECORDED",
        visitId,
        input.reason,
        { status: current.status },
        { status: visit.status, ...(deal ? { dealId: deal.id } : {}) },
        session,
      );
      if (deal) {
        await auditTransition(
          actor,
          meta,
          "DEAL_CREATED",
          deal.id,
          input.reason,
          null,
          { status: deal.status, propertyId: String(deal.propertyId), successfulVisitId: visitId },
          session,
        );
      }
      await notifyVisitParticipants(
        current,
        {
          title: deal ? "Rental Deal created" : "Visit outcome recorded",
          body: deal
            ? "A successful visit created a Deal awaiting payment. The property is now reserved."
            : "Platform staff recorded that the mediated visit did not proceed to a Deal.",
          type: deal ? "DEAL" : "VISIT",
          route: deal ? "/my-deals" : "/my-visits",
        },
        session,
      );
      return { visit, deal };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw propertyAlreadyBooked();
    throw error;
  }
}

async function advanceAvailableVisit<TVisit>(
  actor: VisitActor,
  visitId: string,
  meta: VisitActionMeta,
  auditAction: string,
  reason: string,
  transition: (
    id: Types.ObjectId,
    session: ClientSession,
    current: Awaited<ReturnType<typeof findVisitById>> & {},
  ) => Promise<TVisit>,
  notification?: { title: string; body: string },
  auditDetails?: (
    current: NonNullable<Awaited<ReturnType<typeof findVisitById>>>,
    next: TVisit,
  ) => { before: Record<string, unknown>; after: Record<string, unknown> },
) {
  const id = objectId(visitId);
  return withTransaction(async (session) => {
    const current = await findVisitById(id, { session });
    if (!current) throw new HttpError(404, "NOT_FOUND", "Visit request not found.");
    const property = await lockActivePropertyForBooking(current.propertyId, { session });
    if (!property || (await findActiveReservationByProperty(current.propertyId, { session }))) {
      throw propertyUnavailable();
    }
    const visit = await transition(id, session, current);
    if (!visit) throw transitionConflict();
    const next = visit as { status?: string };
    const details = auditDetails?.(current, visit) ?? {
      before: { status: current.status },
      after: { status: next.status ?? "UNKNOWN" },
    };
    await auditTransition(actor, meta, auditAction, visitId, reason, details.before, details.after, session);
    if (notification) {
      await notifyVisitParticipants(current, { ...notification, type: "VISIT", route: "/my-visits" }, session);
    }
    return visit;
  });
}

async function notifyVisitParticipants(
  visit: { ownerUserId: Types.ObjectId; clientUserId: Types.ObjectId },
  notification: { type: "VISIT" | "DEAL"; title: string; body: string; route: string },
  session: ClientSession,
) {
  for (const recipientUserId of [visit.ownerUserId, visit.clientUserId]) {
    await createNotification({ recipientUserId, ...notification }, { session });
  }
}

async function auditTransition(
  actor: VisitActor,
  meta: VisitActionMeta,
  action: string,
  targetId: string,
  reason: string,
  safeBefore: Record<string, unknown> | null,
  safeAfter: Record<string, unknown> | null,
  session: ClientSession,
) {
  await appendAuditLog(
    {
      actorUserId: objectId(actor.id),
      actorRole: actor.role,
      action,
      targetType: action === "DEAL_CREATED" ? "Deal" : "VisitRequest",
      targetId,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason,
      safeBefore,
      safeAfter,
    },
    { session },
  );
}

function utcMonthWindow(date: Date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return {
    monthKey: `${year}-${String(month + 1).padStart(2, "0")}`,
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 1)),
  };
}

function numericSetting(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) ? value : fallback;
}

async function addVisitComputedState<
  T extends {
    _id: Types.ObjectId;
    status: string;
    propertyId: Types.ObjectId;
    clientAvailability?: Parameters<typeof computeVisitCandidates>[0];
    ownerAvailability?: Parameters<typeof computeVisitCandidates>[1];
  },
>(visits: T[]) {
  const [reservedPropertyIds, dealStatuses] = await Promise.all([
    listActiveReservationPropertyIds(visits.map((visit) => visit.propertyId)),
    listDealStatusesBySuccessfulVisit(
      visits.filter((visit) => visit.status === "DEAL_SUCCESSFUL").map((visit) => visit._id),
    ),
  ]);
  return visits.map((visit) => ({
    ...attachAvailabilityCandidates(visit),
    propertyAvailability: reservedPropertyIds.has(String(visit.propertyId))
      ? ("RESERVED" as const)
      : ("AVAILABLE" as const),
    dealStatus: dealStatuses.get(String(visit._id)) ?? null,
  }));
}

export function attachAvailabilityCandidates<
  T extends {
    clientAvailability?: Parameters<typeof computeVisitCandidates>[0];
    ownerAvailability?: Parameters<typeof computeVisitCandidates>[1];
  },
>(visit: T) {
  const result = computeVisitCandidates(visit.clientAvailability, visit.ownerAvailability);
  return {
    ...visit,
    availabilityCandidates: result.candidates,
    availabilityCandidateMeta: { cap: result.cap, truncated: result.truncated, slotMinutes: VISIT_SLOT_MINUTES },
  };
}

function propertyUnavailable() {
  return new HttpError(409, "PROPERTY_UNAVAILABLE", "This property is no longer available for visit requests.");
}

/** Stable, normalized loser response for a booking-contention race (PCR-15): duplicate key, stale booking
 * revision, or an already-active reservation all mean the same thing to the caller. */
function propertyAlreadyBooked() {
  return new HttpError(
    409,
    "PROPERTY_ALREADY_BOOKED",
    "Sorry, this property is no longer available. Another client has already booked it.",
  );
}

function transitionConflict() {
  return new HttpError(409, "VISIT_TRANSITION_CONFLICT", "Visit state changed or this transition is not allowed.");
}

function availabilityStale() {
  return new HttpError(
    409,
    "VISIT_AVAILABILITY_STALE",
    "Visit availability changed. Refresh the visit before trying again.",
  );
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

function isDuplicateKeyError(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11_000;
}
