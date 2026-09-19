import type { VisitTimeProposalInputDto, VisitTimeProposalResponseDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as proposalService from "../services/visit-time-proposal.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentVisitTimeProposal } from "../views/visit-time-proposal.view.js";
import { presentVisit } from "../views/visit.view.js";

export const create: RequestHandler = asyncHandler(async (request, response) => {
  const proposal = await proposalService.createProposal(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    request.body as VisitTimeProposalInputDto,
    proposalActionMeta(request),
  );
  response.status(201).json(successEnvelope({ proposal: presentVisitTimeProposal(proposal) }));
});

export const respond: RequestHandler = asyncHandler(async (request, response) => {
  const result = await proposalService.respondToProposal(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
    String(request.params.proposalId ?? ""),
    request.body as VisitTimeProposalResponseDto,
    proposalActionMeta(request),
  );
  response.json(
    successEnvelope({
      proposal: presentVisitTimeProposal(result.proposal),
      createdProposal: result.createdProposal ? presentVisitTimeProposal(result.createdProposal) : null,
      visit: presentVisit(result.visit),
    }),
  );
});

export const list: RequestHandler = asyncHandler(async (request, response) => {
  const proposals = await proposalService.listProposalsForVisit(
    request.authenticatedUser!,
    String(request.params.visitId ?? ""),
  );
  response.json(successEnvelope({ proposals: proposals.map(presentVisitTimeProposal) }));
});

function proposalActionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
