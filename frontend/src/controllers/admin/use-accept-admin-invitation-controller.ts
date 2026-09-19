import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { acceptAdminInvitation } from "../../models/api/admin.api";

export function useAcceptAdminInvitationController(token: string) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const acceptance = useMutation({
    mutationFn: acceptAdminInvitation,
    onError: () => setError("This invitation is invalid, expired, or already used. Ask the Super Admin to reissue it."),
    onSuccess: () => setError(null),
  });
  const validationError =
    !token || !/^[0-9a-f]{64}$/.test(token)
      ? "This invitation link is invalid."
      : password.length > 0 && password.length < 8
        ? "Password must be at least 8 characters."
        : confirmation.length > 0 && password !== confirmation
          ? "Passwords do not match."
          : null;

  return {
    password,
    setPassword,
    confirmation,
    setConfirmation,
    error,
    validationError,
    acceptance,
    submit: () => acceptance.mutate({ token, password }),
    canSubmit: !validationError && password.length >= 8 && password === confirmation && !acceptance.isPending,
  };
}
