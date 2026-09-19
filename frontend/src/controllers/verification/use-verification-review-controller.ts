import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getVerificationReviewDocuments,
  getVerificationReviewQueue,
  reviewVerificationCase,
  type VerificationReviewQueueCase,
} from "../../models/api/verification.api";
import { queryKeys } from "../../models/query-keys";

const reviewQueueKey = ["verification", "review-queue"] as const;
const reviewDocumentsKey = (caseId: string) => ["verification", "review-documents", caseId] as const;

interface ApiErrorEnvelope {
  error?: { code?: string };
}

/**
 * Converts expected server-side verification-review failures into safe staff guidance.
 *
 * @param error - The API error envelope thrown by the shared API client.
 * @returns A concise reviewer-facing explanation.
 */
export function getVerificationReviewErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;

  switch (code) {
    case "FORBIDDEN":
      return "Your account does not have permission to review verification cases.";
    case "VERIFICATION_NOT_PENDING":
      return "This case was already decided by another reviewer. The queue has been refreshed.";
    case "VERIFICATION_NOT_ACTIONABLE":
      return "This case has an applicant lifecycle or integrity exception. Refresh the queue and contact the platform operator.";
    case "VERIFICATION_DOCUMENTS_UNAVAILABLE":
      return "The private documents are unavailable. Do not approve this case; contact the platform operator.";
    default:
      return "The verification action could not be completed. Please refresh the queue and try again.";
  }
}

/** Coordinates the authorized verification queue, short-lived document review, and final decisions. */
export function useVerificationReviewController() {
  const queryClient = useQueryClient();
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const queue = useQuery({ queryKey: reviewQueueKey, queryFn: ({ signal }) => getVerificationReviewQueue(signal) });
  const documents = useQuery({
    queryKey: reviewDocumentsKey(selectedCaseId ?? "none"),
    queryFn: ({ signal }) => getVerificationReviewDocuments(selectedCaseId!, signal),
    enabled: selectedCaseId !== null,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const review = useMutation({
    mutationFn: reviewVerificationCase,
    onSuccess: async () => {
      if (selectedCaseId) queryClient.removeQueries({ queryKey: reviewDocumentsKey(selectedCaseId) });
      setSelectedCaseId(null);
      setRejectionReason("");
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: reviewQueueKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
    onError: (error) => {
      setActionError(getVerificationReviewErrorMessage(error));
      void queryClient.invalidateQueries({ queryKey: reviewQueueKey });
    },
  });

  const selectedCase =
    queue.data?.verificationCases.find((verificationCase) => verificationCase.id === selectedCaseId) ?? null;

  function openCase(verificationCase: VerificationReviewQueueCase) {
    setActionError(null);
    setRejectionReason("");
    setSelectedCaseId(verificationCase.id);
  }

  function decide(status: "APPROVED" | "REJECTED") {
    if (!selectedCase) return;
    const reason = rejectionReason.trim();
    if (status === "REJECTED" && reason.length < 3) {
      setActionError("Enter a clear rejection reason of at least three characters.");
      return;
    }
    setActionError(null);
    review.mutate({ caseId: selectedCase.id, status, ...(status === "REJECTED" ? { rejectionReason: reason } : {}) });
  }

  return {
    queue,
    documents,
    review,
    selectedCase,
    rejectionReason,
    setRejectionReason,
    actionError,
    openCase,
    decide,
  };
}
