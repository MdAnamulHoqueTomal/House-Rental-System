import { Router } from "express";

import { mine, review, reviewDocuments, reviewQueue, submit } from "../controllers/verification.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin, requireOrigin } from "../middleware/require-origin.js";
import { requirePermission } from "../middleware/require-permission.js";
import { validateBody } from "../middleware/validate.js";
import { reviewVerificationCaseSchema, submitVerificationCaseSchema } from "../validators/verification.validator.js";

/** Verification routes. Private document metadata is never returned from these endpoints. */
export const verificationRouter = Router();

verificationRouter.post("/", requireBrowserOrigin, authenticate, validateBody(submitVerificationCaseSchema), submit);
verificationRouter.get("/mine", authenticate, mine);
verificationRouter.get("/review-queue", authenticate, requirePermission("USER_VERIFICATION"), reviewQueue);
verificationRouter.get(
  "/:caseId/review-documents",
  authenticate,
  requirePermission("USER_VERIFICATION"),
  reviewDocuments,
);
verificationRouter.patch(
  "/:caseId/review",
  requireOrigin,
  authenticate,
  requirePermission("USER_VERIFICATION"),
  validateBody(reviewVerificationCaseSchema),
  review,
);
