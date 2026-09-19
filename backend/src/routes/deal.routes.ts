import { paymentInitiationSchema } from "@rental/contracts";
import { Router } from "express";

import { cancel, checkout, mine, staffQueue, verifyPayment } from "../controllers/deal.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin, requireOrigin } from "../middleware/require-origin.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { requirePermission } from "../middleware/require-permission.js";
import { validateBody } from "../middleware/validate.js";
import { z } from "zod";

export const dealRouter = Router();

dealRouter.get("/mine", authenticate, mine);
dealRouter.get("/staff", authenticate, requirePermission("DEAL_FINALIZATION"), staffQueue);
dealRouter.post(
  "/:dealId/checkout",
  requireBrowserOrigin,
  authenticate,
  validateBody(paymentInitiationSchema),
  checkout,
);
// Each call may query SSLCommerz, so it is rate limited like other externally-backed actions.
dealRouter.post(
  "/:dealId/verify-payment",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("payments:verify", 30, 15 * 60 * 1000),
  verifyPayment,
);
dealRouter.post(
  "/:dealId/cancel",
  requireOrigin,
  authenticate,
  requirePermission("DEAL_FINALIZATION"),
  validateBody(z.object({ reason: z.string().trim().min(10).max(500) }).strict()),
  cancel,
);
