import { apiRequest } from "./api-client";

/** Opaque server-owned record for a provider-verified private document. */
export interface VerificationDocument {
  id: string;
}
export interface VerificationCase {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt: string;
  rejectionReason: string | null;
}

/** Minimal applicant identity and document count shown only to authorized verification reviewers. */
export interface VerificationReviewQueueCase extends VerificationCase {
  applicant: { id: string; name: string; email: string; role: "HOUSE_OWNER" | "CLIENT" };
  /** The phone number the applicant submitted, for the reviewer to confirm. Null on legacy cases. */
  phoneNumber: string | null;
  documentCount: number;
}

/** A short-lived signed private-document link issued only after a reviewer opens one case. */
export interface VerificationReviewDocument {
  id: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  expiresAt: string;
}
export const getMyVerificationCases = (signal: AbortSignal | null = null) =>
  apiRequest<{ verificationCases: VerificationCase[] }>("/verification-cases/mine", { signal });
export const submitVerificationCase = (documents: VerificationDocument[]) =>
  apiRequest<{ verificationCase: VerificationCase }>("/verification-cases", {
    method: "POST",
    body: JSON.stringify({ documentUploadIds: documents.map((document) => document.id) }),
  });
export const createVerificationUploadSignature = (signal: AbortSignal | null = null) =>
  apiRequest<{
    upload: {
      apiKey: string;
      timestamp: number;
      signature: string;
      folder: string;
      publicId: string;
      uploadUrl: string;
      type: "private";
      signedParameters: { allowedFormats: string };
    };
  }>("/uploads/verification-signature", {
    method: "POST",
    body: JSON.stringify({ filename: "identity-document" }),
    signal,
  });
export const verifyVerificationDocument = (
  publicId: string,
  version: number,
  checksumSha256: string,
  signal: AbortSignal | null = null,
) =>
  apiRequest<{ document: VerificationDocument }>("/uploads/verification-document", {
    method: "POST",
    body: JSON.stringify({ publicId, version, checksumSha256 }),
    signal,
  });

/** Lists pending cases for a reviewer authorized by the backend. */
export const getVerificationReviewQueue = (signal: AbortSignal | null = null) =>
  apiRequest<{
    verificationCases: VerificationReviewQueueCase[];
    total: number;
    integrityExceptionCount: number;
  }>("/verification-cases/review-queue", { signal });

/** Requests expiring private-document links for one currently pending case. */
export const getVerificationReviewDocuments = (caseId: string, signal: AbortSignal | null = null) =>
  apiRequest<{ documents: VerificationReviewDocument[]; expiresAt: string }>(
    `/verification-cases/${caseId}/review-documents`,
    { signal },
  );

/** Records an authorized final verification decision. */
export const reviewVerificationCase = (input: {
  caseId: string;
  status: "APPROVED" | "REJECTED";
  rejectionReason?: string;
}) =>
  apiRequest<{ verificationCase: VerificationCase }>(`/verification-cases/${input.caseId}/review`, {
    method: "PATCH",
    body: JSON.stringify({
      status: input.status,
      ...(input.rejectionReason ? { rejectionReason: input.rejectionReason } : {}),
    }),
  });
