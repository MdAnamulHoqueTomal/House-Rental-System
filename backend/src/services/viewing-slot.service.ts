import {
  PLATFORM_POLICY,
  type OwnerViewingSlotCreateDto,
  type OwnerViewingSlotUpdateDto,
  type UserRole,
  type ViewingSlotInputDto,
} from "@rental/contracts";
import { type ClientSession, Types } from "mongoose";

import { appendAuditLog } from "../repositories/audit.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import { advanceOwnedPropertyViewingSlotRevision } from "../repositories/property.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import { listActiveVisitsByViewingSlot } from "../repositories/visit.repository.js";
import {
  closeOwnedPropertyViewingSlot,
  countFutureOpenPropertyViewingSlots,
  createPropertyViewingSlot,
  findOverlappingPropertyViewingSlot,
  findPropertyViewingSlotById,
  updateOwnedPropertyViewingSlot,
} from "../repositories/viewing-slot.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";
import { validateViewingSlotSchedule, viewingSlotEditCutoff } from "../utils/viewing-slot.js";

interface ViewingSlotActor {
  id: string;
  role: UserRole;
}

interface ViewingSlotActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

export async function addOwnerViewingSlot(
  actor: ViewingSlotActor,
  propertyId: string,
  input: OwnerViewingSlotCreateDto,
  meta: ViewingSlotActionMeta,
) {
  const ownerUserId = await requireApprovedOwner(actor);
  const id = objectId(propertyId);
  validateViewingSlotSchedule(input);

  return withTransaction(async (session) => {
    const property = await advanceOwnedPropertyViewingSlotRevision(id, ownerUserId, input.expectedScheduleRevision, {
      session,
    });
    if (!property) throw scheduleConflict();
    const slotCount = await countFutureOpenPropertyViewingSlots(id, new Date(), { session });
    if (slotCount >= PLATFORM_POLICY.viewingSlots.maximumPerListing) {
      throw new HttpError(
        409,
        "VIEWING_SLOT_LIMIT_REACHED",
        "This property already has the maximum number of future viewing slots.",
      );
    }
    await ensureNoOverlap(id, input, undefined, session);
    const slot = await createPropertyViewingSlot(id, ownerUserId, input, { session });
    await auditSlot(actor, meta, "PROPERTY_VIEWING_SLOT_CREATED", slot.id, null, slotAuditState(slot), session);
    return { slot, scheduleRevision: property.viewingSlotRevision };
  });
}

export async function editOwnerViewingSlot(
  actor: ViewingSlotActor,
  propertyId: string,
  slotId: string,
  input: OwnerViewingSlotUpdateDto,
  meta: ViewingSlotActionMeta,
) {
  const ownerUserId = await requireApprovedOwner(actor);
  const id = objectId(propertyId);
  const viewingSlotId = objectId(slotId);
  validateViewingSlotSchedule(input);

  return withTransaction(async (session) => {
    const current = await findPropertyViewingSlotById(viewingSlotId, { session });
    if (!current || !current.propertyId.equals(id) || !current.ownerUserId.equals(ownerUserId)) throw notFound();
    if (current.startAt <= viewingSlotEditCutoff()) throw slotLocked();
    if (current.reservedCount > 0) throw slotLocked();
    const property = await advanceOwnedPropertyViewingSlotRevision(id, ownerUserId, input.expectedScheduleRevision, {
      session,
    });
    if (!property) throw scheduleConflict();
    await ensureNoOverlap(id, input, viewingSlotId, session);
    const slot = await updateOwnedPropertyViewingSlot(
      viewingSlotId,
      id,
      ownerUserId,
      input.expectedSlotRevision,
      input,
      { session },
    );
    if (!slot) throw slotConflict();
    await auditSlot(
      actor,
      meta,
      "PROPERTY_VIEWING_SLOT_UPDATED",
      slot.id,
      slotAuditState(current),
      slotAuditState(slot),
      session,
    );
    return { slot, scheduleRevision: property.viewingSlotRevision };
  });
}

export async function closeOwnerViewingSlot(
  actor: ViewingSlotActor,
  propertyId: string,
  slotId: string,
  input: { expectedSlotRevision: number; expectedScheduleRevision: number },
  meta: ViewingSlotActionMeta,
) {
  const ownerUserId = await requireApprovedOwner(actor);
  const id = objectId(propertyId);
  const viewingSlotId = objectId(slotId);

  return withTransaction(async (session) => {
    const current = await findPropertyViewingSlotById(viewingSlotId, { session });
    if (!current || !current.propertyId.equals(id) || !current.ownerUserId.equals(ownerUserId)) throw notFound();
    if (current.startAt <= new Date()) throw slotLocked();
    const property = await advanceOwnedPropertyViewingSlotRevision(id, ownerUserId, input.expectedScheduleRevision, {
      session,
    });
    if (!property) throw scheduleConflict();
    const slot = await closeOwnedPropertyViewingSlot(viewingSlotId, id, ownerUserId, input.expectedSlotRevision, {
      session,
    });
    if (!slot) throw slotConflict();
    await auditSlot(
      actor,
      meta,
      "PROPERTY_VIEWING_SLOT_CLOSED",
      slot.id,
      slotAuditState(current),
      slotAuditState(slot),
      session,
    );
    const visits = await listActiveVisitsByViewingSlot(viewingSlotId, { session });
    for (const visit of visits) {
      await createNotification(
        {
          recipientUserId: visit.clientUserId,
          type: "VISIT",
          title: "Viewing slot closed",
          body: "The Owner closed your selected viewing slot. Your existing request remains recorded for coordination.",
          route: "/my-visits",
        },
        { session },
      );
    }
    return { slot, scheduleRevision: property.viewingSlotRevision };
  });
}

async function requireApprovedOwner(actor: ViewingSlotActor) {
  if (actor.role !== "HOUSE_OWNER")
    throw new HttpError(403, "FORBIDDEN", "Only House Owners can manage viewing slots.");
  const ownerUserId = objectId(actor.id);
  const owner = await findUserById(ownerUserId);
  if (!owner || owner.verificationStatus !== "APPROVED") {
    throw new HttpError(403, "VERIFICATION_REQUIRED", "Approved house-owner verification is required.");
  }
  return ownerUserId;
}

async function ensureNoOverlap(
  propertyId: Types.ObjectId,
  slot: ViewingSlotInputDto,
  excludedSlotId: Types.ObjectId | undefined,
  session: ClientSession,
) {
  const overlap = await findOverlappingPropertyViewingSlot(
    propertyId,
    new Date(slot.startAt),
    new Date(slot.endAt),
    excludedSlotId,
    { session },
  );
  if (overlap) {
    throw new HttpError(409, "VIEWING_SLOT_OVERLAP", "This viewing slot overlaps another open slot.");
  }
}

function slotAuditState(slot: { startAt: Date; endAt: Date; timezone: string; capacity: number; status: string }) {
  return {
    startAt: slot.startAt,
    endAt: slot.endAt,
    timezone: slot.timezone,
    capacity: slot.capacity,
    status: slot.status,
  };
}

async function auditSlot(
  actor: ViewingSlotActor,
  meta: ViewingSlotActionMeta,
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
      targetType: "PropertyViewingSlot",
      targetId,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason: "Owner managed a property viewing slot.",
      safeBefore,
      safeAfter,
    },
    { session },
  );
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

function notFound() {
  return new HttpError(404, "NOT_FOUND", "Viewing slot not found.");
}

function scheduleConflict() {
  return new HttpError(409, "VIEWING_SCHEDULE_CONFLICT", "The property schedule changed. Refresh and retry.");
}

function slotConflict() {
  return new HttpError(409, "VIEWING_SLOT_CONFLICT", "The viewing slot changed. Refresh and retry.");
}

function slotLocked() {
  return new HttpError(409, "VIEWING_SLOT_LOCKED", "This viewing slot can no longer be edited; close it instead.");
}
