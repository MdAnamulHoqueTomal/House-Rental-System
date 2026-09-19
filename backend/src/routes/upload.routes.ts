import { Router } from "express";

import {
  signature,
  verificationSignature,
  verify,
  verifyVerificationDocument,
} from "../controllers/upload.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireBrowserOrigin } from "../middleware/require-origin.js";
import { rateLimitMiddleware } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import {
  createPropertyUploadSignatureSchema,
  verifyPropertyUploadSchema,
  verifyVerificationDocumentSchema,
} from "../validators/upload.validator.js";

/** Direct-upload signing and verification routes; the backend never proxies image bytes. */
export const uploadRouter = Router();
uploadRouter.post(
  "/signature",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("uploads:property-signature", 20, 15 * 60 * 1000),
  validateBody(createPropertyUploadSignatureSchema),
  signature,
);
uploadRouter.post(
  "/verify",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("uploads:property-verify", 40, 15 * 60 * 1000),
  validateBody(verifyPropertyUploadSchema),
  verify,
);
uploadRouter.post(
  "/verification-signature",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("uploads:verification-signature", 20, 15 * 60 * 1000),
  validateBody(createPropertyUploadSignatureSchema),
  verificationSignature,
);
uploadRouter.post(
  "/verification-document",
  requireBrowserOrigin,
  authenticate,
  rateLimitMiddleware("uploads:verification-document", 40, 15 * 60 * 1000),
  validateBody(verifyVerificationDocumentSchema),
  verifyVerificationDocument,
);
