import type { UserRole, VerificationStatus } from "@rental/contracts";

/** Safe, document-free representation of a verification case. */
export interface VerificationCaseViewInput {
  _id: { toString(): string };
  applicantUserId: { toString(): string };
  status: VerificationStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
  reviewedByUserId: { toString(): string } | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Presents verification status without exposing private document metadata. */
export function presentVerificationCase(verificationCase: VerificationCaseViewInput) {
  return {
    id: verificationCase._id.toString(),
    applicantUserId: verificationCase.applicantUserId.toString(),
    status: verificationCase.status,
    submittedAt: verificationCase.submittedAt,
    reviewedAt: verificationCase.reviewedAt,
    reviewedByUserId: verificationCase.reviewedByUserId?.toString() ?? null,
    rejectionReason: verificationCase.rejectionReason,
    createdAt: verificationCase.createdAt,
    updatedAt: verificationCase.updatedAt,
  };
}

interface VerificationReviewQueueCaseViewInput extends VerificationCaseViewInput {
  /** The applicant's phone number as submitted, for the reviewer to confirm. Absent on legacy cases. */
  phoneNumber?: string | null;
  documentUploadIds?: unknown[];
  /** Legacy embedded documents from pre-VerificationUpload cases. */
  documents?: unknown[];
}

interface VerificationApplicantViewInput {
  _id: { toString(): string };
  displayName: string;
  email: string;
  role: UserRole;
}

/** Presents a pending case to an authorized reviewer without exposing private document metadata. */
export function presentVerificationReviewQueueItem(
  verificationCase: VerificationReviewQueueCaseViewInput,
  applicant: VerificationApplicantViewInput,
) {
  return {
    ...presentVerificationCase(verificationCase),
    applicant: {
      id: applicant._id.toString(),
      name: applicant.displayName,
      email: applicant.email,
      role: applicant.role,
    },
    phoneNumber: verificationCase.phoneNumber ?? null,
    documentCount: verificationCase.documentUploadIds?.length || verificationCase.documents?.length || 0,
  };
}
