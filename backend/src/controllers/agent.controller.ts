import type { CreateAgentProfileDto, UpdateAgentProfileDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as agentService from "../services/agent.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentManagedAgent } from "../views/agent.view.js";

export const list: RequestHandler = asyncHandler(async (_request, response) => {
  const agents = await agentService.listManagedAgents();
  response.json(successEnvelope({ agents: agents.map(presentManagedAgent) }));
});

export const create: RequestHandler = asyncHandler(async (request, response) => {
  const agent = await agentService.createManagedAgent(
    request.authenticatedUser!,
    request.body as CreateAgentProfileDto,
    actionMeta(request),
  );
  response.status(201).json(successEnvelope({ agent: presentManagedAgent(agent) }));
});

export const update: RequestHandler = asyncHandler(async (request, response) => {
  const agent = await agentService.updateManagedAgent(
    request.authenticatedUser!,
    String(request.params.agentId ?? ""),
    request.body as UpdateAgentProfileDto,
    actionMeta(request),
  );
  response.json(successEnvelope({ agent: presentManagedAgent(agent) }));
});

function actionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
