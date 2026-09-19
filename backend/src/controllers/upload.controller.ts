import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as uploadService from "../services/upload.service.js";
import { successEnvelope } from "../utils/envelopes.js";

/** Returns a short-lived owner-scoped Cloudinary direct-upload signature. */
export const signature: RequestHandler = asyncHandler(async (request, response) => {
  const upload = await uploadService.createPropertyUploadSignature(request.authenticatedUser!.id);
  response.json(successEnvelope({ upload }));
});
/** Verifies an uploaded asset with Cloudinary before it may be attached to a property. */
export const verify: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { publicId: string; version: number };
  const asset = await uploadService.verifyPropertyUpload(request.authenticatedUser!.id, body.publicId, body.version);
  response.json(successEnvelope({ asset }));
});
/** Returns a private identity-document upload signature for an authenticated applicant. */
export const verificationSignature: RequestHandler = asyncHandler(async (request, response) => {
  const upload = await uploadService.createVerificationDocumentUploadSignature(request.authenticatedUser!.id);
  response.json(successEnvelope({ upload }));
});
/** Verifies a private document and returns metadata suitable only for verification submission. */
export const verifyVerificationDocument: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { publicId: string; version: number; checksumSha256: string };
  const document = await uploadService.verifyVerificationDocumentUpload(
    request.authenticatedUser!.id,
    body.publicId,
    body.version,
    body.checksumSha256,
  );
  response.json(successEnvelope({ document }));
});
