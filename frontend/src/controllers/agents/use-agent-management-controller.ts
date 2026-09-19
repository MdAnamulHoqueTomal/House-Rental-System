import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { createAgent, getManagedAgents, updateAgent } from "../../models/api/agent.api";
import { queryKeys } from "../../models/query-keys";

interface ApiErrorEnvelope {
  error?: { code?: string; details?: { field?: string; message?: string }[] };
}

const KEY_NOT_CONFIGURED_MESSAGE =
  "Agent contact details are stored encrypted, and the server has no PRIVATE_FIELD_ENCRYPTION_KEY configured. Set it in the backend environment and restart the server.";

function errorCode(error: unknown) {
  return typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;
}

/** Explains why the Agent directory could not be loaded, instead of always blaming permissions. */
export function agentDirectoryErrorMessage(error: unknown) {
  switch (errorCode(error)) {
    case "PRIVATE_FIELD_KEY_NOT_CONFIGURED":
      return KEY_NOT_CONFIGURED_MESSAGE;
    case "PRIVATE_FIELD_KEY_INVALID":
      return "The server's PRIVATE_FIELD_ENCRYPTION_KEY does not match the key these Agent records were encrypted with.";
    case "FORBIDDEN":
    case "UNAUTHORIZED":
      return "Confirm this account has Agent management permission, then retry.";
    default:
      return "The Agent directory could not be loaded. Try again, and check the server logs if it keeps failing.";
  }
}

/** The server's own field-level validation messages, so a rejected form says exactly what to fix. */
function validationMessages(error: unknown) {
  const details = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.details : undefined;
  const messages = (details ?? [])
    .map((detail) => detail.message)
    .filter((message): message is string => Boolean(message));
  return [...new Set(messages)];
}

export function agentManagementErrorMessage(error: unknown) {
  const code = errorCode(error);
  switch (code) {
    case "VALIDATION_FAILED": {
      const messages = validationMessages(error);
      return messages.length > 0
        ? `Check the form: ${messages.join(" ")}`
        : "Check the form: one of the values is not valid.";
    }
    case "PRIVATE_FIELD_KEY_NOT_CONFIGURED":
      return KEY_NOT_CONFIGURED_MESSAGE;
    case "AGENT_EMAIL_CONFLICT":
      return "An Agent profile already uses that email.";
    case "AGENT_REVISION_CONFLICT":
      return "This Agent changed in another session. Refresh and try again.";
    case "AGENT_STATUS_CONFLICT":
      return "Only an active Agent can be available for assignment.";
    default:
      return "The Agent management action could not be completed.";
  }
}

export function useAgentManagementController() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  const agents = useQuery({ queryKey: queryKeys.agents.list(), queryFn: ({ signal }) => getManagedAgents(signal) });
  const callbacks = {
    onSuccess: () => {
      setFeedback({ kind: "success" as const, message: "Agent directory updated." });
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.agents.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.assignableAgents() }),
      ]);
    },
    onError: (error: unknown) => setFeedback({ kind: "error" as const, message: agentManagementErrorMessage(error) }),
  };
  const creation = useMutation({ mutationFn: createAgent, ...callbacks });
  const update = useMutation({ mutationFn: updateAgent, ...callbacks });

  return { agents, creation, update, feedback, clearFeedback: () => setFeedback(null) };
}
