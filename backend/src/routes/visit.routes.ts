import { Router } from "express";

import {
  assignAgent,
  assignableAgents,
  confirmDate,
  confirmTime,
  create,
  markVisited,
  mine,
  recordBookingIntent,
  recordOutcome,
  reassignAgent,
  staffQueue,
  updateAvailability,
  withdraw,
} from "../controllers/visit.controller.js";
import {
  create as createProposal,
  list as listProposals,
  respond as respondToProposal,
} from "../controllers/visit-time-proposal.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin, requireOrigin } from "../middleware/require-origin.js";
import { requirePermission } from "../middleware/require-permission.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import {
  assignVisitAgentSchema,
  confirmVisitDateSchema,
  confirmVisitTimeSchema,
  createVisitRequestSchema,
  createVisitTimeProposalSchema,
  markVisitVisitedSchema,
  recordVisitOutcomeSchema,
  reassignVisitAgentSchema,
  respondVisitTimeProposalSchema,
  updateVisitAvailabilitySchema,
  visitStaffQueueQuerySchema,
} from "../validators/visit.validator.js";

export const visitRouter = Router();

visitRouter.get("/mine", authenticate, mine);
visitRouter.get(
  "/staff",
  authenticate,
  requirePermission("VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"),
  validateQuery(visitStaffQueueQuerySchema),
  staffQueue,
);
visitRouter.get("/assignable-agents", authenticate, requirePermission("AGENT_ASSIGNMENT"), assignableAgents);
visitRouter.post("/", requireBrowserOrigin, authenticate, validateBody(createVisitRequestSchema), create);
visitRouter.patch(
  "/:visitId/availability",
  requireBrowserOrigin,
  authenticate,
  validateBody(updateVisitAvailabilitySchema),
  updateAvailability,
);
visitRouter.post(
  "/:visitId/confirm-time",
  requireBrowserOrigin,
  authenticate,
  validateBody(confirmVisitTimeSchema),
  confirmTime,
);
visitRouter.post("/:visitId/withdraw", requireBrowserOrigin, authenticate, withdraw);
visitRouter.post("/:visitId/booking-intent", requireBrowserOrigin, authenticate, recordBookingIntent);
visitRouter.get("/:visitId/proposals", authenticate, listProposals);
visitRouter.post(
  "/:visitId/proposals",
  requireBrowserOrigin,
  authenticate,
  validateBody(createVisitTimeProposalSchema),
  createProposal,
);
visitRouter.post(
  "/:visitId/proposals/:proposalId/respond",
  requireBrowserOrigin,
  authenticate,
  validateBody(respondVisitTimeProposalSchema),
  respondToProposal,
);
visitRouter.post(
  "/:visitId/confirm-date",
  requireOrigin,
  authenticate,
  requirePermission("VISIT_COORDINATION"),
  validateBody(confirmVisitDateSchema),
  confirmDate,
);
visitRouter.post(
  "/:visitId/assign-agent",
  requireOrigin,
  authenticate,
  requirePermission("AGENT_ASSIGNMENT"),
  validateBody(assignVisitAgentSchema),
  assignAgent,
);
visitRouter.post(
  "/:visitId/reassign-agent",
  requireOrigin,
  authenticate,
  requirePermission("AGENT_ASSIGNMENT"),
  validateBody(reassignVisitAgentSchema),
  reassignAgent,
);
visitRouter.post(
  "/:visitId/mark-visited",
  requireOrigin,
  authenticate,
  requirePermission("VISIT_COORDINATION"),
  validateBody(markVisitVisitedSchema),
  markVisited,
);
visitRouter.post(
  "/:visitId/outcome",
  requireOrigin,
  authenticate,
  requirePermission("DEAL_FINALIZATION"),
  validateBody(recordVisitOutcomeSchema),
  recordOutcome,
);
