import type { VisitAvailabilityUpdateDto, VisitStatus } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as visitService from "../services/visit.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentDeal } from "../views/deal.view.js";
import { presentVisit } from "../views/visit.view.js";

export const create: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { propertyId: string; slotId?: string; expectedSlotRevision?: number };
  const visit = await visitService.requestPropertyVisit(request.authenticatedUser!, body, visitActionMeta(request));
  response.status(201).json(successEnvelope({ visit: presentVisit(visit) }));
});

export const mine: RequestHandler = asyncHandler(async (request, response) => {
  const visits = await visitService.listParticipantVisits(request.authenticatedUser!);
  response.json(successEnvelope({ visits: visits.map(presentVisit) }));
});

export const staffQueue: RequestHandler = asyncHandler(async (_request, response) => {
  const query = response.locals.validatedQuery as { status?: VisitStatus };
  const visits = await visitService.listStaffVisits(query.status);
  response.json(successEnvelope({ visits: visits.map(presentVisit) }));
});

export const assignableAgents: RequestHandler = asyncHandler(async (_request, response) => {
  const agents = await visitService.listAssignableVisitAgents();
  response.json(
    successEnvelope({
      agents: agents.map((agent) => ({
        id: String(agent._id),
        employeeCode: agent.employeeCode,
        displayName: agent.displayName,
      })),
    }),
  );
});

export const withdraw: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.withdrawVisit(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const recordBookingIntent: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.recordClientBookingIntent(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const updateAvailability: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.updateVisitAvailability(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as VisitAvailabilityUpdateDto,
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const confirmDate: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.confirmVisitDate(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as { scheduledFor: string; expectedAvailabilityRevision: number; reason: string },
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

/** Lets the Client fix the schedule to a slot inside the Owner's published availability. */
export const confirmTime: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.confirmVisitTimeAsClient(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as { scheduledFor: string; expectedAvailabilityRevision: number },
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const assignAgent: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.assignVisitAgent(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as { agentProfileId: string; expectedAssignmentRevision: number; reason: string },
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const reassignAgent: RequestHandler = asyncHandler(async (request, response) => {
  const visit = await visitService.reassignVisitAgent(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as { agentProfileId: string; expectedAssignmentRevision: number; reason: string },
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const markVisited: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { reason: string };
  const visit = await visitService.markVisitVisited(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    body.reason,
    visitActionMeta(request),
  );
  response.json(successEnvelope({ visit: presentVisit(visit) }));
});

export const recordOutcome: RequestHandler = asyncHandler(async (request, response) => {
  const result = await visitService.recordOfficialVisitOutcome(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as Parameters<typeof visitService.recordOfficialVisitOutcome>[2],
    visitActionMeta(request),
  );
  response.json(
    successEnvelope({
      visit: presentVisit(result.visit),
      deal: result.deal ? presentDeal(result.deal) : null,
    }),
  );
});

function visitActionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
