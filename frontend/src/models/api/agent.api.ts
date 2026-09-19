import type { AgentProfileDto, CreateAgentProfileDto, UpdateAgentProfileDto } from "@rental/contracts";

import { apiRequest } from "./api-client";

export const getManagedAgents = (signal: AbortSignal | null = null) =>
  apiRequest<{ agents: AgentProfileDto[] }>("/agent-management", { signal });

export const createAgent = (input: CreateAgentProfileDto) =>
  apiRequest<{ agent: AgentProfileDto }>("/agent-management", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const updateAgent = (input: UpdateAgentProfileDto & { agentId: string }) => {
  const { agentId, ...body } = input;
  return apiRequest<{ agent: AgentProfileDto }>(`/agent-management/${encodeURIComponent(agentId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
};
