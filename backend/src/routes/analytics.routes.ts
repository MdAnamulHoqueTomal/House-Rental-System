import { Router } from "express";

import { bookingsDrilldown, summary } from "../controllers/analytics.controller.js";
import { authenticate, requireSuperAdmin } from "../middleware/authenticate.js";
import { validateQuery } from "../middleware/validate.js";
import { analyticsDrilldownQuerySchema, analyticsSummaryQuerySchema } from "../validators/analytics.validator.js";

/** Super Admin platform-wide analytics: aggregate summary plus an identity drill-down. */
export const analyticsRouter = Router();
analyticsRouter.get("/summary", authenticate, requireSuperAdmin, validateQuery(analyticsSummaryQuerySchema), summary);
analyticsRouter.get(
  "/bookings",
  authenticate,
  requireSuperAdmin,
  validateQuery(analyticsDrilldownQuerySchema),
  bookingsDrilldown,
);
