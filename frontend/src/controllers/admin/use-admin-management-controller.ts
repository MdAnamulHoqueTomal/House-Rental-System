import type { AdminPermission } from "@rental/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { changeAdminPermission, deactivateAdmin, getManagedAdmins, inviteAdmin } from "../../models/api/admin.api";
import { queryKeys } from "../../models/query-keys";

interface ApiErrorEnvelope {
  error?: { code?: string };
}

export function getAdminManagementErrorMessage(error: unknown) {
  const code = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;
  switch (code) {
    case "ADMIN_EMAIL_UNAVAILABLE":
      return "That email belongs to an account that cannot receive an Admin invitation.";
    case "ADMIN_INVITATION_DELIVERY_FAILED":
      return "The invitation was secured, but email delivery failed. Restore SMTP and reissue the invitation.";
    case "ADMIN_NOT_ACTIVE":
    case "ADMIN_STATUS_CONFLICT":
      return "The Admin account state changed. Refresh and try again.";
    default:
      return "The Admin management action could not be completed.";
  }
}

export function useAdminManagementController() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const admins = useQuery({ queryKey: queryKeys.admins.list(), queryFn: ({ signal }) => getManagedAdmins(signal) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.admins.all() });
  const mutationCallbacks = {
    onSuccess: () => {
      setActionError(null);
      void refresh();
    },
    onError: (error: unknown) => {
      setSuccessMessage(null);
      setActionError(getAdminManagementErrorMessage(error));
    },
  };
  const invitation = useMutation({
    mutationFn: inviteAdmin,
    ...mutationCallbacks,
    onSuccess: (result) => {
      mutationCallbacks.onSuccess();
      setSuccessMessage(result.message);
    },
  });
  const permission = useMutation({ mutationFn: changeAdminPermission, ...mutationCallbacks });
  const deactivation = useMutation({ mutationFn: deactivateAdmin, ...mutationCallbacks });

  return {
    admins,
    invitation,
    permission,
    deactivation,
    actionError,
    successMessage,
    clearFeedback: () => {
      setActionError(null);
      setSuccessMessage(null);
    },
    invite: (input: { email: string; displayName: string; reason: string }, onSuccess?: () => void) => {
      if (onSuccess) invitation.mutate(input, { onSuccess });
      else invitation.mutate(input);
    },
    setPermission: (input: {
      adminId: string;
      permission: AdminPermission;
      action: "grant" | "revoke";
      reason: string;
    }) => permission.mutate(input),
    deactivate: (adminId: string, reason: string) => deactivation.mutate({ adminId, reason }),
  };
}
