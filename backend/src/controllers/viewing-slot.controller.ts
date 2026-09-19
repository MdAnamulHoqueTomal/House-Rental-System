import type { OwnerViewingSlotCreateDto, OwnerViewingSlotUpdateDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as viewingSlotService from "../services/viewing-slot.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentOwnerViewingSlot } from "../views/viewing-slot.view.js";

export const create: RequestHandler = asyncHandler(async (request, response) => {
  const result = await viewingSlotService.addOwnerViewingSlot(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    request.body as OwnerViewingSlotCreateDto,
    actionMeta(request),
  );
  response
    .status(201)
    .json(successEnvelope({ slot: presentOwnerViewingSlot(result.slot), scheduleRevision: result.scheduleRevision }));
});

export const update: RequestHandler = asyncHandler(async (request, response) => {
  const result = await viewingSlotService.editOwnerViewingSlot(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    String(request.params.slotId ?? ""),
    request.body as OwnerViewingSlotUpdateDto,
    actionMeta(request),
  );
  response.json(
    successEnvelope({ slot: presentOwnerViewingSlot(result.slot), scheduleRevision: result.scheduleRevision }),
  );
});

export const close: RequestHandler = asyncHandler(async (request, response) => {
  const result = await viewingSlotService.closeOwnerViewingSlot(
    request.authenticatedUser!,
    String(request.params.propertyId ?? ""),
    String(request.params.slotId ?? ""),
    request.body as { expectedSlotRevision: number; expectedScheduleRevision: number },
    actionMeta(request),
  );
  response.json(
    successEnvelope({ slot: presentOwnerViewingSlot(result.slot), scheduleRevision: result.scheduleRevision }),
  );
});

function actionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
