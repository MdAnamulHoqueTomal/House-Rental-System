import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuthContext } from "../../app/AuthContext";
import {
  flagProperty,
  getFlaggedPropertyQueue,
  getPropertyFraudInventory,
  resolveFlaggedProperty,
  type FlaggedPropertyQueueItem,
  type PropertyReviewQueueItem,
} from "../../models/api/property.api";
import { queryKeys } from "../../models/query-keys";

export type { FlaggedPropertyQueueItem, PropertyReviewQueueItem };

interface ApiErrorEnvelope {
  error?: { code?: string; message?: string };
}

export function getPropertyModerationErrorMessage(error: unknown): string {
  const apiError = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error : undefined;
  switch (apiError?.code) {
    case "PROPERTY_ENFORCEMENT_RESTRICTED":
      return "Resolve every active visit and Deal before archiving this property.";
    case "PROPERTY_NOT_FLAGGABLE":
    case "PROPERTY_NOT_FLAGGED":
    case "PROPERTY_FLAG_DECISION_CONFLICT":
      return "Another reviewer changed this property. The moderation queues have been refreshed.";
    case "FORBIDDEN":
      return "Your account does not have the required fraud-moderation authority.";
    default:
      return apiError?.message ?? "The moderation action could not be completed. Refresh and try again.";
  }
}

/** Coordinates least-privilege Admin flags and Super Admin final dispositions. */
export function usePropertyModerationController() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const [flaggedPage, setFlaggedPage] = useState(1);
  const [selectedActiveId, setSelectedActiveId] = useState<string | null>(null);
  const [selectedFlaggedId, setSelectedFlaggedId] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [resolutionReason, setResolutionReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const inventory = useQuery({
    queryKey: queryKeys.properties.fraudInventory(),
    queryFn: ({ signal }) => getPropertyFraudInventory(signal),
  });
  const flaggedQueue = useQuery({
    queryKey: queryKeys.properties.flaggedQueue(flaggedPage),
    queryFn: ({ signal }) => getFlaggedPropertyQueue(flaggedPage, 25, signal),
    enabled: isSuperAdmin,
  });

  const refreshModeration = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.properties.fraudInventory() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.properties.flaggedQueue() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.properties.public() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.properties.mine() }),
    ]);
  };
  const flagMutation = useMutation({
    mutationFn: flagProperty,
    onSuccess: async () => {
      setSelectedActiveId(null);
      setFlagReason("");
      setActionError(null);
      setSuccessMessage("The property is hidden from public discovery and queued for final review.");
      await refreshModeration();
    },
    onError: async (error) => {
      setSuccessMessage(null);
      setActionError(getPropertyModerationErrorMessage(error));
      await refreshModeration();
    },
  });
  const resolutionMutation = useMutation({
    mutationFn: resolveFlaggedProperty,
    onSuccess: async (_data, variables) => {
      setSelectedFlaggedId(null);
      setResolutionReason("");
      setActionError(null);
      setSuccessMessage(
        variables.action === "RESTORE" ? "The property is public again." : "The property was archived.",
      );
      await refreshModeration();
    },
    onError: async (error) => {
      setSuccessMessage(null);
      setActionError(getPropertyModerationErrorMessage(error));
      await refreshModeration();
    },
  });

  const selectedActive = inventory.data?.properties.find((property) => property.id === selectedActiveId) ?? null;
  const selectedFlagged = flaggedQueue.data?.properties.find((property) => property.id === selectedFlaggedId) ?? null;
  const flaggedTotalPages = Math.max(1, Math.ceil((flaggedQueue.data?.pagination.total ?? 0) / 25));

  const selectActive = (property: PropertyReviewQueueItem) => {
    setSelectedActiveId(property.id);
    setFlagReason("");
    clearMessages();
  };
  const selectFlagged = (property: FlaggedPropertyQueueItem) => {
    setSelectedFlaggedId(property.id);
    setResolutionReason("");
    clearMessages();
  };
  const submitFlag = () => {
    const reason = flagReason.trim();
    if (!selectedActive || reason.length < 10) {
      setActionError("Enter a specific safety-review reason of at least 10 characters.");
      return;
    }
    clearMessages();
    flagMutation.mutate({ propertyId: selectedActive.id, reason });
  };
  const resolveFlag = (action: "RESTORE" | "ARCHIVE") => {
    const reason = resolutionReason.trim();
    if (!selectedFlagged || reason.length < 10) {
      setActionError("Enter a final-decision reason of at least 10 characters.");
      return;
    }
    clearMessages();
    resolutionMutation.mutate({ propertyId: selectedFlagged.id, action, reason });
  };
  function clearMessages() {
    setActionError(null);
    setSuccessMessage(null);
  }

  return {
    isSuperAdmin,
    flaggedPage,
    setFlaggedPage,
    flaggedTotalPages,
    inventory,
    flaggedQueue,
    flagMutation,
    resolutionMutation,
    selectedActive,
    selectedFlagged,
    flagReason,
    setFlagReason,
    resolutionReason,
    setResolutionReason,
    actionError,
    successMessage,
    selectActive,
    selectFlagged,
    submitFlag,
    resolveFlag,
  };
}
