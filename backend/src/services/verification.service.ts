import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import { getCloudinaryClient } from "../config/cloudinary.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import {
  createVerificationCase,
  decidePendingVerificationCase,
  findPendingVerificationCaseForApplicant,
  findVerificationCaseWithPrivateDocuments,
  listActionablePendingVerificationReviewQueue,
  listVerificationCasesForApplicant,
} from "../repositories/verification.repository.js";
import { findUserById, lockUserPhoneNumber, updateUserVerificationStatus } from "../repositories/user.repository.js";
import {
  consumeVerificationUploads,
  findVerificationUploadsForCase,
} from "../repositories/verification-upload.repository.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { logOperationalWarning } from "../utils/structured-logger.js";
import { withTransaction } from "../utils/transactions.js";

export interface VerificationRequestMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

const PRIVATE_DOCUMENT_URL_TTL_SECONDS = 5 * 60;

/** Submits a private verification case for an email-verified participant who has added a phone number. */
export async function submitVerificationCase(applicantId: string, documentUploadIds: string[]) {
  const applicantUserId = requireObjectId(applicantId, "Authenticated user");
  const uploadIds = documentUploadIds.map((id) => requireObjectId(id, "Verification upload"));
  if (new Set(uploadIds.map(String)).size !== uploadIds.length) {
    throw new HttpError(400, "VALIDATION_FAILED", "Each verification upload may be submitted only once.");
  }
  const applicant = await findUserById(applicantUserId);

  if (!applicant || !["HOUSE_OWNER", "CLIENT"].includes(applicant.role)) {
    throw new HttpError(403, "FORBIDDEN", "Only house owners and clients can submit verification documents.");
  }
  if (!applicant.emailVerifiedAt) {
    throw new HttpError(403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before submitting documents.");
  }
  if (applicant.verificationStatus === "APPROVED") {
    throw new HttpError(409, "VERIFICATION_ALREADY_APPROVED", "Your account is already verified.");
  }
  const phoneNumber = applicant.phoneNumber;
  if (!phoneNumber) {
    throw new HttpError(
      409,
      "PHONE_NUMBER_REQUIRED",
      "Add your phone number on your profile before submitting verification documents.",
    );
  }
  if (await findPendingVerificationCaseForApplicant(applicantUserId)) {
    throw new HttpError(409, "VERIFICATION_ALREADY_PENDING", "A verification case is already awaiting review.");
  }

  try {
    return await withTransaction(async (session) => {
      // Serializes with a concurrent phone change so the snapshot below is always the number on the account.
      const lock = await lockUserPhoneNumber(applicantUserId, phoneNumber, { session });
      if (lock.matchedCount !== 1) {
        throw new HttpError(409, "PROFILE_UPDATE_CONFLICT", "Your phone number changed. Review it and submit again.");
      }
      const verificationCase = await createVerificationCase(
        { applicantUserId, documentUploadIds: uploadIds, submittedAt: new Date(), phoneNumber },
        { session },
      );
      const consumed = await consumeVerificationUploads(applicantUserId, uploadIds, verificationCase._id, new Date(), {
        session,
      });
      if (consumed.modifiedCount !== uploadIds.length) {
        throw new HttpError(
          409,
          "VERIFICATION_UPLOAD_INVALID",
          "One or more verification documents are expired, already used, or do not belong to you.",
        );
      }
      return verificationCase;
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, "VERIFICATION_ALREADY_PENDING", "A verification case is already awaiting review.");
    }
    throw error;
  }
}

/** Lists the authenticated applicant's document-free verification history. */
export function listMyVerificationCases(applicantId: string) {
  return listVerificationCasesForApplicant(requireObjectId(applicantId, "Authenticated user"));
}

/** Lists the bounded pending queue for an authorized verification reviewer. */
export async function listVerificationReviewQueue(limit = 50) {
  const queue = await listActionablePendingVerificationReviewQueue(limit);
  if (queue.integrityExceptionCount > 0) {
    logOperationalWarning("verification.pending_integrity_exceptions", {
      integrityExceptionCount: queue.integrityExceptionCount,
    });
  }
  return queue;
}

/** Embedded document shape from pre-VerificationUpload verification cases. */
interface LegacyEmbeddedDocument {
  objectKey: string;
  mimeType: string;
  sizeBytes: number;
}

/** Issues short-lived private-document URLs only for an authorized review of a pending case. */
export async function issueVerificationReviewDocuments(
  verificationCaseId: string,
  reviewer: { id: string; role: UserRole },
  meta: VerificationRequestMeta,
) {
  const caseId = requireObjectId(verificationCaseId, "Verification case");
  const verificationCase = await findVerificationCaseWithPrivateDocuments(caseId);
  if (!verificationCase || verificationCase.status !== "PENDING") {
    throw new HttpError(409, "VERIFICATION_NOT_PENDING", "This verification case is no longer awaiting review.");
  }
  const applicant = await findUserById(verificationCase.applicantUserId);
  if (!isActionableVerificationApplicant(applicant)) {
    throw new HttpError(
      409,
      "VERIFICATION_NOT_ACTIONABLE",
      "This verification case has an applicant integrity or lifecycle exception.",
    );
  }

  const expiresAt = new Date(Date.now() + PRIVATE_DOCUMENT_URL_TTL_SECONDS * 1000);
  const expiresAtSeconds = Math.floor(expiresAt.getTime() / 1000);
  const client = getCloudinaryClient();

  // Try new VerificationUpload records first.
  const uploads = await findVerificationUploadsForCase(caseId);

  let reviewDocuments: {
    id: string;
    mimeType: string;
    sizeBytes: number;
    downloadUrl: string;
    expiresAt: Date;
  }[];

  if (uploads.length > 0 && uploads.length === verificationCase.documentUploadIds.length) {
    // New format: generate URLs from separate VerificationUpload records.
    reviewDocuments = uploads.map((document) => ({
      id: String(document._id),
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      downloadUrl: client.utils.private_download_url(document.publicId, cloudinaryFormat(document.mimeType), {
        resource_type: "image",
        type: "private",
        attachment: false,
        expires_at: expiresAtSeconds,
      }),
      expiresAt,
    }));
  } else {
    // Legacy format: documents are embedded directly on the case document.
    const rawCase = verificationCase.toObject() as unknown as Record<string, unknown>;
    const legacyDocs = Array.isArray(rawCase.documents) ? (rawCase.documents as LegacyEmbeddedDocument[]) : [];

    if (legacyDocs.length === 0) {
      throw new HttpError(
        409,
        "VERIFICATION_DOCUMENTS_UNAVAILABLE",
        "Verification documents are unavailable for review.",
      );
    }

    reviewDocuments = legacyDocs.map((document, index) => ({
      id: `${String(caseId)}-legacy-${index}`,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      downloadUrl: client.utils.private_download_url(document.objectKey, cloudinaryFormat(document.mimeType), {
        resource_type: "image",
        type: "private",
        attachment: false,
        expires_at: expiresAtSeconds,
      }),
      expiresAt,
    }));
  }

  await appendAuditLog({
    actorUserId: requireObjectId(reviewer.id, "Authenticated user"),
    actorRole: reviewer.role,
    action: "VERIFICATION_DOCUMENTS_ACCESSED",
    targetType: "VerificationCase",
    targetId: verificationCase.id,
    requestId: meta.requestId,
    ipHash: hashIdentifier(meta.ipAddress),
    userAgentSummary: meta.userAgent.slice(0, 300),
    reason: "Private verification documents issued for authorized review.",
    safeBefore: { status: "PENDING" },
    safeAfter: { documentCount: reviewDocuments.length, urlExpiresAt: expiresAt },
  });

  return { documents: reviewDocuments, expiresAt };
}

/** Records a final review decision and synchronizes the user's verification status atomically. */
export async function reviewVerificationCase(
  verificationCaseId: string,
  reviewer: { id: string; role: UserRole },
  decision: { status: "APPROVED" | "REJECTED"; rejectionReason?: string },
  meta: VerificationRequestMeta,
) {
  const caseId = requireObjectId(verificationCaseId, "Verification case");
  const reviewerUserId = requireObjectId(reviewer.id, "Authenticated user");
  const reviewedAt = new Date();

  return withTransaction(async (session) => {
    const reviewedCase = await decidePendingVerificationCase(
      caseId,
      reviewerUserId,
      decision.status,
      decision.status === "REJECTED" ? decision.rejectionReason!.trim() : null,
      reviewedAt,
      { session },
    );
    if (!reviewedCase) {
      throw new HttpError(409, "VERIFICATION_NOT_PENDING", "This verification case is no longer awaiting review.");
    }

    // Approving confirms the phone number the reviewer saw, provided it is still the one on the account.
    const applicant = await findUserById(reviewedCase.applicantUserId, { session });
    const confirmsPhone =
      decision.status === "APPROVED" &&
      Boolean(reviewedCase.phoneNumber) &&
      applicant?.phoneNumber === reviewedCase.phoneNumber;
    const user = await updateUserVerificationStatus(reviewedCase.applicantUserId, decision.status, {
      session,
      ...(confirmsPhone ? { phoneVerifiedAt: reviewedAt } : {}),
    });
    if (!user) {
      throw new HttpError(
        409,
        "VERIFICATION_NOT_ACTIONABLE",
        "This verification case has an applicant integrity or lifecycle exception.",
      );
    }

    await appendAuditLog(
      {
        actorUserId: reviewerUserId,
        actorRole: reviewer.role,
        action: "VERIFICATION_CASE_REVIEWED",
        targetType: "VerificationCase",
        targetId: reviewedCase.id,
        requestId: meta.requestId,
        ipHash: hashIdentifier(meta.ipAddress),
        userAgentSummary: meta.userAgent.slice(0, 300),
        reason: decision.status === "REJECTED" ? decision.rejectionReason!.trim() : "Verification approved.",
        safeBefore: { status: "PENDING" },
        safeAfter: {
          status: decision.status,
          applicantUserId: String(reviewedCase.applicantUserId),
          phoneVerified: confirmsPhone,
        },
      },
      { session },
    );
    return reviewedCase;
  });
}

function requireObjectId(value: string, subject: string) {
  if (!Types.ObjectId.isValid(value)) {
    throw new HttpError(400, "VALIDATION_FAILED", `${subject} identifier is invalid.`);
  }
  return new Types.ObjectId(value);
}

function cloudinaryFormat(mimeType: string) {
  const format = mimeType.replace(/^image\//, "").toLowerCase();
  if (format === "jpeg") return "jpg";
  if (["png", "webp"].includes(format)) return format;
  throw new HttpError(409, "VERIFICATION_DOCUMENTS_UNAVAILABLE", "Verification documents are unavailable for review.");
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function isActionableVerificationApplicant(
  applicant: { role: UserRole; status: string } | null,
): applicant is { role: "HOUSE_OWNER" | "CLIENT"; status: "ACTIVE" } {
  return applicant?.status === "ACTIVE" && (applicant.role === "HOUSE_OWNER" || applicant.role === "CLIENT");
}
