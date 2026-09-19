import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getPropertyReviewQueue, reviewProperty, type PropertyReviewQueueItem } from "../../models/api/property.api";
import { queryKeys } from "../../models/query-keys";

export type { PropertyReviewQueueItem };

interface ApiErrorEnvelope {
  error?: { code?: string; message?: string };
}

/** Converts expected moderation conflicts into safe, actionable staff guidance. */
export function getPropertyReviewErrorMessage(error: unknown): string {
  const apiError = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error : undefined;

  switch (apiError?.code) {
    case "FORBIDDEN":
      return "Your account does not have permission to manage property listings.";
    case "PROPERTY_NOT_MODERATABLE":
      return "This listing was already decided by another reviewer. The queue has been refreshed.";
    default:
      return apiError?.message ?? "The listing decision could not be completed. Refresh the queue and try again.";
  }
}

/** Coordinates the permission-scoped property queue and race-safe moderation decisions. */
export function usePropertyReviewController() {
  const queryClient = useQueryClient();
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const queue = useQuery({
    queryKey: queryKeys.properties.reviewQueue(),
    queryFn: ({ signal }) => getPropertyReviewQueue(signal),
  });
  const review = useMutation({
    mutationFn: reviewProperty,
    onSuccess: async (_data, variables) => {
      setSelectedPropertyId(null);
      setRejectionReason("");
      setActionError(null);
      setSuccessMessage(
        variables.action === "APPROVE"
          ? "Listing approved and published successfully."
          : "Listing returned to the owner for correction.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.properties.reviewQueue() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.properties.public() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
    onError: (error) => {
      setSuccessMessage(null);
      setActionError(getPropertyReviewErrorMessage(error));
      void queryClient.invalidateQueries({ queryKey: queryKeys.properties.reviewQueue() });
    },
  });

  const selectedProperty = queue.data?.properties.find((property) => property.id === selectedPropertyId) ?? null;

  function openProperty(property: PropertyReviewQueueItem) {
    setSelectedPropertyId(property.id);
    setRejectionReason("");
    setActionError(null);
    setSuccessMessage(null);
  }

  function decide(action: "APPROVE" | "REJECT") {
    if (!selectedProperty) return;
    const reason = rejectionReason.trim();
    if (action === "REJECT" && reason.length < 3) {
      setActionError("A moderation reason must be at least 3 characters.");
      setSuccessMessage(null);
      return;
    }
    setActionError(null);
    setSuccessMessage(null);
    review.mutate({
      propertyId: selectedProperty.id,
      action,
      ...(action === "REJECT" ? { reason } : {}),
    });
  }

  return {
    queue,
    review,
    selectedProperty,
    rejectionReason,
    setRejectionReason,
    actionError,
    successMessage,
    openProperty,
    decide,
  };
}
