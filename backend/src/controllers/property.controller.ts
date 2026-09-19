import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as propertyService from "../services/property.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import {
  presentFlaggedPropertyQueueItem,
  presentProperty,
  presentPropertyReviewQueueItem,
} from "../views/property.view.js";

/** Creates a private owner draft. */
export const create: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.createOwnerProperty(
    request.authenticatedUser!.id,
    request.body as Record<string, unknown>,
  );
  response.status(201).json(successEnvelope({ property: presentProperty(property, true) }));
});
/** Updates owner-controlled fields. */
export const update: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.editOwnerProperty(
    request.authenticatedUser!.id,
    String(request.params.propertyId ?? ""),
    request.body as Record<string, unknown>,
  );
  response.json(successEnvelope({ property: presentProperty(property!, true) }));
});
/** Submits an owner property for staff moderation. */
export const submit: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.submitOwnerProperty(
    request.authenticatedUser!.id,
    String(request.params.propertyId ?? ""),
  );
  response.json(successEnvelope({ property: presentProperty(property!, true) }));
});
/** Returns submitted listings to a reviewer with LISTING_MANAGEMENT capability. */
export const reviewQueue: RequestHandler = asyncHandler(async (_request, response) => {
  const properties = await propertyService.listPropertyReviewQueue();
  response.json(
    successEnvelope({
      properties: properties.map(({ property, owner }) => presentPropertyReviewQueueItem(property, owner)),
    }),
  );
});
/** Applies an authorized listing decision. */
export const moderate: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { action: "APPROVE" | "REJECT"; reason?: string };
  const property = await propertyService.moderateProperty(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    body.action,
    body.reason,
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property, true) }));
});
/** Returns active listings to a least-privilege fraud moderator. */
export const fraudInventory: RequestHandler = asyncHandler(async (_request, response) => {
  const properties = await propertyService.listPropertyFraudInventory();
  response.json(
    successEnvelope({
      properties: properties.map(({ property, owner }) => presentPropertyReviewQueueItem(property, owner)),
    }),
  );
});
/** Applies a reasoned, permission-scoped flag to an active listing. */
export const flag: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.flagActiveProperty(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    (request.body as { reason: string }).reason,
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property, true) }));
});
/** Returns fraud-flagged listings only to the current Super Admin. */
export const flaggedQueue: RequestHandler = asyncHandler(async (_request, response) => {
  const query = response.locals.validatedQuery as { page: number; limit: number };
  const result = await propertyService.listFlaggedPropertyQueue(query.page, query.limit);
  response.json(
    successEnvelope({
      properties: result.items.map(({ property, owner, flaggedBy }) =>
        presentFlaggedPropertyQueueItem(property, owner, flaggedBy),
      ),
      pagination: { page: result.page, limit: result.limit, total: result.total },
    }),
  );
});
/** Applies a Super Admin final restore or archive decision. */
export const resolveFlagged: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { action: "RESTORE" | "ARCHIVE"; reason: string };
  const property = await propertyService.resolveFlaggedProperty(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    body.action,
    body.reason,
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property, true) }));
});
/** Archives an owned property. */
export const archive: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.archiveOwnerProperty(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property!, true) }));
});
/** Restores an archived owned property to a private draft. */
export const restore: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.restoreOwnerPropertyToDraft(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property!, true) }));
});
export const scheduleAvailability: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.scheduleOwnerPropertyAvailability(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    request.body as { availableFrom: string; timezone: string; expectedAvailabilityRevision: number },
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property, true) }));
});
export const relist: RequestHandler = asyncHandler(async (request, response) => {
  const property = await propertyService.relistOwnerProperty(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    (request.body as { expectedAvailabilityRevision: number }).expectedAvailabilityRevision,
    propertyActionMeta(request),
  );
  response.json(successEnvelope({ property: presentProperty(property, true) }));
});
/** Returns the authenticated Owner's listings. */
export const mine: RequestHandler = asyncHandler(async (request, response) => {
  const properties = await propertyService.listOwnerProperties(request.authenticatedUser!.id);
  response.json(successEnvelope({ properties: properties.map((property) => presentProperty(property, true)) }));
});

function propertyActionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
