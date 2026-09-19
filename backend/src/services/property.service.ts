import { type ClientSession, Types } from "mongoose";
import type { UserRole, ViewingSlotInputDto } from "@rental/contracts";

import type { CreatePropertyInput } from "../repositories/property.repository.js";
import type { RepositoryWriteOptions } from "../repositories/repository.types.js";
import {
  archiveFlaggedProperty,
  archiveOwnedProperty,
  countFlaggedProperties,
  createProperty,
  countNonArchivedPropertiesForOwner,
  findOwnedPropertyById,
  findPropertyById,
  flagActiveProperty as persistFraudFlag,
  listActivePropertyModerationInventory,
  listFlaggedPropertyModerationQueue,
  listOwnedProperties,
  listPendingPropertyReviewQueue,
  moderatePendingProperty,
  restoreArchivedOwnedProperty,
  restoreFlaggedProperty,
  relistOwnedProperty,
  scheduleOwnedPropertyAvailability,
  updateOwnedProperty,
} from "../repositories/property.repository.js";
import {
  createPropertyViewingSlots,
  hasFutureOpenPropertyViewingSlot,
  listPropertyViewingSlots,
  listViewingSlotsForProperties,
} from "../repositories/viewing-slot.repository.js";
import { findCurrentSystemSetting } from "../repositories/setting.repository.js";
import {
  ensureOwnerPropertyQuota,
  releaseOwnerPropertySlot,
  reserveOwnerPropertySlot,
} from "../repositories/property-quota.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { createNotification } from "../repositories/notification.repository.js";
import { findActiveReservationByProperty, listActiveReservationPropertyIds } from "../repositories/deal.repository.js";
import { findActiveVisitByProperty } from "../repositories/visit.repository.js";
import { findUserById, findUsersByIds } from "../repositories/user.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { withTransaction } from "../utils/transactions.js";
import { validateViewingSlotSchedule } from "../utils/viewing-slot.js";
import { verifyPropertyUpload } from "./upload.service.js";

interface PropertyActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

/** Creates a draft for a verified owner, respecting the configured non-archived listing limit. */
export async function createOwnerProperty(ownerId: string, input: Record<string, unknown>) {
  const ownerUserId = objectId(ownerId);
  const owner = await findUserById(ownerUserId);
  if (!owner || owner.role !== "HOUSE_OWNER" || owner.verificationStatus !== "APPROVED")
    throw new HttpError(403, "VERIFICATION_REQUIRED", "An approved house-owner verification is required.");
  const setting = await findCurrentSystemSetting("OWNER_PROPERTY_LIMIT");
  const limit = typeof setting?.value === "number" ? setting.value : 5;
  const existingCount = await countNonArchivedPropertiesForOwner(ownerUserId);
  await ensureOwnerPropertyQuota(ownerUserId, existingCount);
  const { viewingSlots, ...propertyInput } = input as Record<string, unknown> & {
    viewingSlots: ViewingSlotInputDto[];
  };
  for (const slot of viewingSlots) validateViewingSlotSchedule(slot);
  const verifiedInput = (await withVerifiedMedia(ownerId, propertyInput)) as Omit<
    CreatePropertyInput,
    "ownerUserId" | "status"
  >;
  return withTransaction(async (session) => {
    const reserved = await reserveOwnerPropertySlot(ownerUserId, limit, { session });
    if (!reserved) throw new HttpError(409, "PROPERTY_LIMIT_REACHED", "You have reached the active property limit.");
    const property = await createProperty(
      { ...verifiedInput, ownerUserId, status: "DRAFT", viewingSlotsRequired: true },
      { session },
    );
    await createPropertyViewingSlots(property._id, ownerUserId, viewingSlots, { session });
    return { ...property.toObject(), viewingSlots: await listPropertySlots(property._id, session) };
  });
}

/** Returns the authenticated Owner's private listing portfolio. */
export async function listOwnerProperties(ownerId: string) {
  const properties = await listOwnedProperties(objectId(ownerId));
  const [reservedPropertyIds, slots] = await Promise.all([
    listActiveReservationPropertyIds(properties.map((property) => property._id)),
    listViewingSlotsForProperties(properties.map((property) => property._id)),
  ]);
  const slotsByProperty = new Map<string, typeof slots>();
  for (const slot of slots) {
    const key = String(slot.propertyId);
    const current = slotsByProperty.get(key) ?? [];
    current.push(slot);
    slotsByProperty.set(key, current);
  }
  return properties.map((property) => ({
    ...property,
    viewingSlots: slotsByProperty.get(String(property._id)) ?? [],
    availability:
      property.status === "DEAL_CONFIRMED"
        ? ("RENTED" as const)
        : reservedPropertyIds.has(String(property._id))
          ? ("RESERVED" as const)
          : property.publicationPausedAt && property.availableFrom && property.availableFrom <= new Date()
            ? ("READY_TO_RELIST" as const)
            : property.publicationPausedAt && property.availableFrom
              ? ("SCHEDULED" as const)
              : property.publicationPausedAt
                ? ("UNAVAILABLE" as const)
                : property.status === "ACTIVE"
                  ? ("AVAILABLE" as const)
                  : ("UNAVAILABLE" as const),
  }));
}

/** Lets the verified owner schedule a future reavailability instant after a reservation has ended. */
export async function scheduleOwnerPropertyAvailability(
  owner: { id: string; role: UserRole },
  propertyId: string,
  input: { availableFrom: string; timezone: string; expectedAvailabilityRevision: number },
  meta: PropertyActionMeta,
) {
  const ownerUserId = objectId(owner.id);
  const id = objectId(propertyId);
  const availableFrom = new Date(input.availableFrom);
  if (availableFrom <= new Date())
    throw new HttpError(400, "AVAILABILITY_MUST_BE_FUTURE", "Availability must be scheduled in the future.");
  const property = await findOwnedPropertyById(id, ownerUserId);
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  if (await findActiveReservationByProperty(id))
    throw new HttpError(409, "PROPERTY_RESERVED", "The active Deal must end before availability can be scheduled.");
  const scheduled = await scheduleOwnedPropertyAvailability(
    id,
    ownerUserId,
    input.expectedAvailabilityRevision,
    availableFrom,
    input.timezone,
  );
  if (!scheduled)
    throw new HttpError(
      409,
      "AVAILABILITY_CONFLICT",
      "This listing changed or is not eligible for reavailability. Refresh and retry.",
    );
  await appendAuditLog({
    actorUserId: ownerUserId,
    actorRole: owner.role,
    action: "PROPERTY_REAVAILABILITY_SCHEDULED",
    targetType: "Property",
    targetId: String(id),
    requestId: meta.requestId,
    ipHash: hashIdentifier(meta.ipAddress),
    userAgentSummary: meta.userAgent.slice(0, 300),
    reason: "Owner scheduled reavailability.",
    safeBefore: { availableFrom: property.availableFrom },
    safeAfter: { availableFrom, timezone: input.timezone },
  });
  return scheduled;
}

/** Explicitly republishes an owner listing only after its scheduled instant and reservation have ended. */
export async function relistOwnerProperty(
  owner: { id: string; role: UserRole },
  propertyId: string,
  expectedAvailabilityRevision: number,
  meta: PropertyActionMeta,
) {
  const ownerUserId = objectId(owner.id);
  const id = objectId(propertyId);
  if (await findActiveReservationByProperty(id))
    throw new HttpError(409, "PROPERTY_RESERVED", "The active Deal must end before this listing can be republished.");
  const relisted = await relistOwnedProperty(id, ownerUserId, expectedAvailabilityRevision, new Date());
  if (!relisted)
    throw new HttpError(
      409,
      "RELIST_CONFLICT",
      "This listing is not ready to republish. Refresh and confirm its availability schedule.",
    );
  await appendAuditLog({
    actorUserId: ownerUserId,
    actorRole: owner.role,
    action: "PROPERTY_RELISTED",
    targetType: "Property",
    targetId: String(id),
    requestId: meta.requestId,
    ipHash: hashIdentifier(meta.ipAddress),
    userAgentSummary: meta.userAgent.slice(0, 300),
    reason: "Owner explicitly republished listing after reservation.",
    safeBefore: { publicationPausedAt: true },
    safeAfter: { publicationPausedAt: false },
  });
  return relisted;
}

/** Lists a bounded FIFO moderation queue with safe owner identity for authorized staff. */
export async function listPropertyReviewQueue(limit = 50) {
  const properties = await listPendingPropertyReviewQueue(limit);
  const owners = await findUsersByIds(properties.map((property) => property.ownerUserId));
  const ownersById = new Map(owners.map((owner) => [String(owner._id), owner]));

  return properties.flatMap((property) => {
    const owner = ownersById.get(String(property.ownerUserId));
    return owner ? [{ property, owner }] : [];
  });
}

/** Lists active listings and safe Owner identity for a FRAUD_MODERATION Admin. */
export async function listPropertyFraudInventory(limit = 50) {
  const properties = await listActivePropertyModerationInventory(limit);
  const owners = await findUsersByIds(properties.map((property) => property.ownerUserId));
  const ownersById = new Map(owners.map((owner) => [String(owner._id), owner]));
  return properties.flatMap((property) => {
    const owner = ownersById.get(String(property.ownerUserId));
    return owner ? [{ property, owner }] : [];
  });
}

/** Lists fraud-flagged properties with safe Owner and flag-author identity for final disposition. */
export async function listFlaggedPropertyQueue(page = 1, limit = 25) {
  const [properties, total] = await Promise.all([
    listFlaggedPropertyModerationQueue(page, limit),
    countFlaggedProperties(),
  ]);
  const users = await findUsersByIds([
    ...properties.map((property) => property.ownerUserId),
    ...properties.flatMap((property) => (property.flaggedByUserId ? [property.flaggedByUserId] : [])),
  ]);
  const usersById = new Map(users.map((user) => [String(user._id), user]));
  const items = properties.flatMap((property) => {
    const owner = usersById.get(String(property.ownerUserId));
    const flaggedBy = property.flaggedByUserId ? usersById.get(String(property.flaggedByUserId)) : null;
    return owner && flaggedBy ? [{ property, owner, flaggedBy }] : [];
  });
  return { items, total, page, limit };
}

/** Edits only draft or returned-for-correction listings owned by the authenticated owner. */
export async function editOwnerProperty(ownerId: string, propertyId: string, input: Record<string, unknown>) {
  const ownerUserId = objectId(ownerId);
  const id = objectId(propertyId);
  const property = await findOwnedPropertyById(id, ownerUserId);
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  if (property.status !== "DRAFT")
    throw new HttpError(409, "PROPERTY_NOT_EDITABLE", "Only draft listings can be edited.");
  const { viewingSlots, ...propertyInput } = input as Record<string, unknown> & {
    viewingSlots?: ViewingSlotInputDto[];
  };
  if (viewingSlots) {
    throw new HttpError(
      409,
      "VIEWING_SLOTS_MANAGED_SEPARATELY",
      "Use the viewing-slot controls to add, edit, or close viewing times.",
    );
  }
  const updated = await updateOwnedProperty(id, ownerUserId, {
    ...(await withVerifiedMedia(ownerId, propertyInput)),
    viewingSlotsRequired: true,
  });
  if (!updated) throw new HttpError(409, "PROPERTY_UPDATE_CONFLICT", "Property state changed. Refresh and retry.");
  return { ...updated.toObject(), viewingSlots: await listPropertySlots(id) };
}

/** Submits a verified owner's listing for staff review after explicit terms acceptance. */
export async function submitOwnerProperty(ownerId: string, propertyId: string) {
  const ownerUserId = objectId(ownerId);
  const id = objectId(propertyId);
  const owner = await findUserById(ownerUserId);
  if (owner?.verificationStatus !== "APPROVED")
    throw new HttpError(403, "VERIFICATION_REQUIRED", "An approved house-owner verification is required.");
  const property = await findOwnedPropertyById(id, ownerUserId);
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  if (property.status !== "DRAFT")
    throw new HttpError(409, "PROPERTY_NOT_SUBMITTABLE", "This property cannot be submitted for review.");
  if (property.viewingSlotsRequired && !(await hasFutureOpenPropertyViewingSlot(id, new Date()))) {
    throw new HttpError(
      409,
      "VIEWING_SLOT_REQUIRED",
      "Add at least one future viewing slot before submitting this property.",
    );
  }
  return updateOwnedProperty(id, ownerUserId, {
    status: "PENDING_REVIEW",
    termsAcceptedAt: new Date(),
    reviewReason: null,
  });
}

/** Applies a final authorized moderation action to a pending property. */
export async function moderateProperty(
  reviewer: { id: string; role: UserRole },
  propertyId: string,
  action: "APPROVE" | "REJECT",
  reason?: string,
  meta?: { requestId: string; ipAddress: string; userAgent: string },
) {
  const id = objectId(propertyId);
  const reviewerUserId = objectId(reviewer.id);
  const before = await findPropertyById(id);

  return withTransaction(async (session) => {
    const property = await moderatePendingProperty(
      id,
      reviewerUserId,
      action === "APPROVE"
        ? { status: "ACTIVE", reviewReason: null }
        : { status: "DRAFT", reviewReason: reason!.trim() },
      { session },
    );
    if (!property) {
      throw new HttpError(
        409,
        "PROPERTY_NOT_MODERATABLE",
        "This property is no longer eligible for that moderation action.",
      );
    }

    if (meta) {
      const auditAction = action === "APPROVE" ? "PROPERTY_APPROVED" : "PROPERTY_REJECTED";
      const auditReason = action === "APPROVE" ? "Listing approved for public discovery." : reason!.trim();
      await appendAuditLog(
        {
          actorUserId: reviewerUserId,
          actorRole: reviewer.role,
          action: auditAction,
          targetType: "Property",
          targetId: property.id,
          requestId: meta.requestId,
          ipHash: hashIdentifier(meta.ipAddress),
          userAgentSummary: meta.userAgent.slice(0, 300),
          reason: auditReason,
          safeBefore: before ? { status: before.status } : null,
          safeAfter: { status: property.status },
        },
        { session },
      );
    }

    return property;
  });
}

/** Immediately hides one active listing through a least-privilege, conditional fraud flag. */
export async function flagActiveProperty(
  reviewer: { id: string; role: UserRole },
  propertyId: string,
  reason: string,
  meta: PropertyActionMeta,
) {
  const id = objectId(propertyId);
  const reviewerUserId = objectId(reviewer.id);
  return withTransaction(async (session) => {
    const before = await findPropertyById(id, { session });
    if (!before) throw new HttpError(404, "NOT_FOUND", "Property not found.");
    const property = await persistFraudFlag(id, reviewerUserId, reason.trim(), { session });
    if (!property)
      throw new HttpError(409, "PROPERTY_NOT_FLAGGABLE", "Only an active listing can receive a new fraud flag.");

    await appendPropertyModerationAudit(
      reviewer,
      property.id,
      "PROPERTY_FLAGGED",
      reason.trim(),
      before.status,
      property.status,
      meta,
      { session },
    );
    await createNotification(
      {
        recipientUserId: property.ownerUserId,
        type: "SYSTEM",
        title: "Property temporarily removed for review",
        body: "One of your properties has been removed from public discovery while the platform completes a safety review.",
        route: "/my-properties",
      },
      { session },
    );
    return property;
  });
}

/** Restores or archives a fraud-flagged listing after Super Admin authorization. */
export async function resolveFlaggedProperty(
  reviewer: { id: string; role: UserRole },
  propertyId: string,
  action: "RESTORE" | "ARCHIVE",
  reason: string,
  meta: PropertyActionMeta,
) {
  const id = objectId(propertyId);
  const reviewerUserId = objectId(reviewer.id);
  return withTransaction(async (session) => {
    const before = await findPropertyById(id, { session });
    if (!before) throw new HttpError(404, "NOT_FOUND", "Property not found.");
    if (before.status !== "FLAGGED" || !before.flaggedAt)
      throw new HttpError(409, "PROPERTY_NOT_FLAGGED", "This property is no longer awaiting a flag decision.");

    if (action === "ARCHIVE") {
      if (await findActiveReservationByProperty(id, { session }))
        throw new HttpError(
          409,
          "PROPERTY_ENFORCEMENT_RESTRICTED",
          "Resolve the property's active Deal before enforcement archive.",
        );
      if (await findActiveVisitByProperty(id, { session }))
        throw new HttpError(
          409,
          "PROPERTY_ENFORCEMENT_RESTRICTED",
          "Resolve the property's active visit requests before enforcement archive.",
        );
    }

    const property =
      action === "RESTORE"
        ? await restoreFlaggedProperty(id, reviewerUserId, { session })
        : await archiveFlaggedProperty(id, reviewerUserId, { session });
    if (!property)
      throw new HttpError(409, "PROPERTY_FLAG_DECISION_CONFLICT", "The flag was already decided by another reviewer.");
    if (action === "ARCHIVE") await releaseOwnerPropertySlot(property.ownerUserId, { session });

    await appendPropertyModerationAudit(
      reviewer,
      property.id,
      action === "RESTORE" ? "PROPERTY_FLAG_RESTORED" : "PROPERTY_FLAG_ARCHIVED",
      reason.trim(),
      before.status,
      property.status,
      meta,
      { session },
    );
    await createNotification(
      {
        recipientUserId: property.ownerUserId,
        type: "SYSTEM",
        title: action === "RESTORE" ? "Property restored" : "Property archived after safety review",
        body:
          action === "RESTORE"
            ? "Your property has been restored to public discovery after platform review."
            : "Your property was archived after platform safety review. Contact support if you need clarification.",
        route: "/my-properties",
      },
      { session },
    );
    return property;
  });
}

/** Archives an owned property and removes it from public search immediately. */
export async function archiveOwnerProperty(
  owner: { id: string; role: UserRole },
  propertyId: string,
  meta: PropertyActionMeta,
) {
  const ownerUserId = objectId(owner.id);
  const id = objectId(propertyId);
  const property = await findOwnedPropertyById(id, ownerUserId);
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  if (property.status === "ARCHIVED")
    throw new HttpError(409, "PROPERTY_ALREADY_ARCHIVED", "Property is already archived.");
  if (property.status === "FLAGGED")
    throw new HttpError(
      409,
      "PROPERTY_ARCHIVE_RESTRICTED",
      "A flagged listing must be resolved by Super Admin before it can be archived.",
    );
  if (property.status === "DEAL_CONFIRMED")
    throw new HttpError(409, "PROPERTY_ARCHIVE_RESTRICTED", "A confirmed deal cannot be archived.");
  return withTransaction(async (session) => {
    if (await findActiveReservationByProperty(id, { session })) {
      throw new HttpError(409, "PROPERTY_ARCHIVE_RESTRICTED", "A property with an active Deal cannot be archived.");
    }
    const archived = await archiveOwnedProperty(id, ownerUserId, { session });
    if (!archived) throw new HttpError(409, "PROPERTY_ARCHIVE_CONFLICT", "Property state changed. Please retry.");
    await releaseOwnerPropertySlot(ownerUserId, { session });
    await appendAuditLog(
      {
        actorUserId: ownerUserId,
        actorRole: owner.role,
        action: "PROPERTY_ARCHIVED",
        targetType: "Property",
        targetId: String(archived._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: "Owner archived listing from public discovery.",
        safeBefore: { status: property.status },
        safeAfter: { status: archived.status },
      },
      { session },
    );
    return archived;
  });
}

/** Restores an archived owned listing to a quota-controlled private draft. */
export async function restoreOwnerPropertyToDraft(
  owner: { id: string; role: UserRole },
  propertyId: string,
  meta: PropertyActionMeta,
) {
  const ownerUserId = objectId(owner.id);
  const id = objectId(propertyId);
  const currentOwner = await findUserById(ownerUserId);
  if (!currentOwner || currentOwner.role !== "HOUSE_OWNER" || currentOwner.verificationStatus !== "APPROVED")
    throw new HttpError(403, "VERIFICATION_REQUIRED", "An approved house-owner verification is required.");
  const property = await findOwnedPropertyById(id, ownerUserId);
  if (!property) throw new HttpError(404, "NOT_FOUND", "Property not found.");
  if (property.status !== "ARCHIVED")
    throw new HttpError(409, "PROPERTY_NOT_ARCHIVED", "Only archived properties can be restored as drafts.");

  const setting = await findCurrentSystemSetting("OWNER_PROPERTY_LIMIT");
  const limit = typeof setting?.value === "number" ? setting.value : 5;
  const existingCount = await countNonArchivedPropertiesForOwner(ownerUserId);
  await ensureOwnerPropertyQuota(ownerUserId, existingCount);

  return withTransaction(async (session) => {
    const reserved = await reserveOwnerPropertySlot(ownerUserId, limit, { session });
    if (!reserved) throw new HttpError(409, "PROPERTY_LIMIT_REACHED", "You have reached the active property limit.");
    const restored = await restoreArchivedOwnedProperty(id, ownerUserId, { session });
    if (!restored) throw new HttpError(409, "PROPERTY_RESTORE_CONFLICT", "Property state changed. Please retry.");
    await appendAuditLog(
      {
        actorUserId: ownerUserId,
        actorRole: owner.role,
        action: "PROPERTY_RESTORED_TO_DRAFT",
        targetType: "Property",
        targetId: String(restored._id),
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: "Owner restored archived listing to a private draft.",
        safeBefore: { status: property.status },
        safeAfter: { status: restored.status },
      },
      { session },
    );
    return restored;
  });
}

async function appendPropertyModerationAudit(
  reviewer: { id: string; role: UserRole },
  propertyId: string,
  action: string,
  reason: string,
  beforeStatus: string,
  afterStatus: string,
  meta: PropertyActionMeta,
  options: RepositoryWriteOptions,
) {
  await appendAuditLog(
    {
      actorUserId: objectId(reviewer.id),
      actorRole: reviewer.role,
      action,
      targetType: "Property",
      targetId: propertyId,
      requestId: meta.requestId,
      ipHash: hashIdentifier(meta.ipAddress),
      userAgentSummary: meta.userAgent.slice(0, 300),
      reason,
      safeBefore: { status: beforeStatus },
      safeAfter: { status: afterStatus },
    },
    options,
  );
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}

async function withVerifiedMedia(ownerId: string, input: Record<string, unknown>) {
  if (!Array.isArray(input.media)) return input;
  const media = await Promise.all(
    input.media.map(async (asset) => {
      if (!asset || typeof asset !== "object" || !("publicId" in asset) || !("version" in asset))
        throw new HttpError(400, "UPLOAD_INVALID", "Property media must be verified uploads.");
      return verifyPropertyUpload(ownerId, String(asset.publicId), Number(asset.version));
    }),
  );
  return { ...input, media };
}

async function listPropertySlots(propertyId: Types.ObjectId, session?: ClientSession) {
  return listPropertyViewingSlots(propertyId, session ? { session } : {});
}
