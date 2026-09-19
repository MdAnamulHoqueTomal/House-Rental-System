import { Router } from "express";

import { create, list, update } from "../controllers/agent.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireOrigin } from "../middleware/require-origin.js";
import { validateBody } from "../middleware/validate.js";
import { createAgentProfileSchema, updateAgentProfileSchema } from "../validators/agent.validator.js";

export const agentRouter = Router();

agentRouter.get("/", authenticate, requirePermission("AGENT_MANAGEMENT"), list);
agentRouter.post(
  "/",
  requireOrigin,
  authenticate,
  requirePermission("AGENT_MANAGEMENT"),
  validateBody(createAgentProfileSchema),
  create,
);
agentRouter.patch(
  "/:agentId",
  requireOrigin,
  authenticate,
  requirePermission("AGENT_MANAGEMENT"),
  validateBody(updateAgentProfileSchema),
  update,
);
