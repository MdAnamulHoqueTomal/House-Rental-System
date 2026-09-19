import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import * as verificationService from "../services/verification.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { presentVerificationCase, presentVerificationReviewQueueItem } from "../views/verification.view.js";

/** Creates a verification case for the authenticated applicant. */
export const submit: RequestHandler = asyncHandler(async (request, response) => {
  const verificationCase = await verificationService.submitVerificationCase(
    request.authenticatedUser!.id,
    (request.body as { documentUploadIds: string[] }).documentUploadIds,
  );
  response.status(201).json(successEnvelope({ verificationCase: presentVerificationCase(verificationCase) }));
});

/** Returns document-free verification history for the authenticated applicant. */
export const mine: RequestHandler = asyncHandler(async (request, response) => {
  const verificationCases = await verificationService.listMyVerificationCases(request.authenticatedUser!.id);
  response.json(successEnvelope({ verificationCases: verificationCases.map(presentVerificationCase) }));
});

/** Returns the pending verification queue to an authorized reviewer. */
export const reviewQueue: RequestHandler = asyncHandler(async (_request, response) => {
  const queue = await verificationService.listVerificationReviewQueue();
  response.json(
    successEnvelope({
      verificationCases: queue.verificationCases.map((verificationCase) =>
        presentVerificationReviewQueueItem(verificationCase, verificationCase.applicant),
      ),
      total: queue.total,
      integrityExceptionCount: queue.integrityExceptionCount,
    }),
  );
});

/** Issues expiring private-document links for one pending case to an authorized reviewer. */
export const reviewDocuments: RequestHandler = asyncHandler(async (request, response) => {
  const reviewDocuments = await verificationService.issueVerificationReviewDocuments(
    String(request.params.caseId ?? ""),
    request.authenticatedUser!,
    {
      requestId: request.requestId,
      ipAddress: request.ip ?? "unknown",
      userAgent: String(request.headers["user-agent"] ?? "unknown"),
    },
  );
  response.json(successEnvelope(reviewDocuments));
});

/** Records an authorized final verification decision. */
export const review: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { status: "APPROVED" | "REJECTED"; rejectionReason?: string };
  const verificationCase = await verificationService.reviewVerificationCase(
    String(request.params.caseId ?? ""),
    request.authenticatedUser!,
    body,
    {
      requestId: request.requestId,
      ipAddress: request.ip ?? "unknown",
      userAgent: String(request.headers["user-agent"] ?? "unknown"),
    },
  );
  response.json(successEnvelope({ verificationCase: presentVerificationCase(verificationCase) }));
});
