import { Router } from "express";

import {
  acceptInvitation,
  deactivate,
  grantPermission,
  invite,
  list,
  revokePermission,
} from "../controllers/admin.controller.js";
import { authenticate, requireSuperAdmin } from "../middleware/authenticate.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { requireOrigin } from "../middleware/require-origin.js";
import { validateBody } from "../middleware/validate.js";
import {
  acceptAdminInvitationSchema,
  changeAdminPermissionSchema,
  deactivateAdminSchema,
  inviteAdminSchema,
} from "../validators/admin.validator.js";

export const adminRouter = Router();

adminRouter.post(
  "/invitations/accept",
  requireOrigin,
  rateLimitMiddleware("admin:invitation-accept", 5, 15 * 60 * 1000),
  validateBody(acceptAdminInvitationSchema),
  acceptInvitation,
);

adminRouter.get("/", authenticate, requireSuperAdmin, list);
adminRouter.post("/", requireOrigin, authenticate, requireSuperAdmin, validateBody(inviteAdminSchema), invite);
adminRouter.post(
  "/:adminId/permissions/grant",
  requireOrigin,
  authenticate,
  requireSuperAdmin,
  validateBody(changeAdminPermissionSchema),
  grantPermission,
);
adminRouter.post(
  "/:adminId/permissions/revoke",
  requireOrigin,
  authenticate,
  requireSuperAdmin,
  validateBody(changeAdminPermissionSchema),
  revokePermission,
);
adminRouter.post(
  "/:adminId/deactivate",
  requireOrigin,
  authenticate,
  requireSuperAdmin,
  validateBody(deactivateAdminSchema),
  deactivate,
);
