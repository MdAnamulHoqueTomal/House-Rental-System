import type { DealStatus, VisitStatus } from "@rental/contracts";

import { apiRequest } from "./api-client";

export interface AvailabilityWindow {
  startAt: string;
  endAt: string;
}

export interface ParticipantAvailability {
  timezone: string;
  windows: AvailabilityWindow[];
  updatedAt: string;
}

export interface AvailabilityCandidateMeta {
  cap: number;
  truncated: boolean;
  slotMinutes: number;
}

export interface VisitRecord {
  id: string;
  propertyId: string;
  ownerId: string;
  clientId: string;
  status: VisitStatus;
  propertyAvailability?: "AVAILABLE" | "RESERVED";
  /** Status of the Deal this visit produced, or null when it produced none. */
  dealStatus?: DealStatus | null;
  requestedAt: string;
  viewingSlotId: string | null;
  viewingSlotSeatReleasedAt: string | null;
  scheduledFor: string | null;
  dateConfirmedAt: string | null;
  clientAvailability: ParticipantAvailability | null;
  ownerAvailability: ParticipantAvailability | null;
  availabilityRevision: number;
  availabilityCandidates: AvailabilityWindow[];
  availabilityCandidateMeta: AvailabilityCandidateMeta;
  assignedAgentProfileId: string | null;
  agentAssignedAt: string | null;
  assignmentRevision?: number;
  visitedAt: string | null;
  clientBookingIntentAt?: string | null;
  officialOutcome: "DEAL_SUCCESSFUL" | "DEAL_FAILED" | null;
  outcomeRecordedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealRecord {
  id: string;
  propertyId: string;
  ownerId: string;
  clientId: string;
  successfulVisitId: string;
  status: DealStatus;
  currency: "BDT";
  /** The single amount the Client pays: the whole agreed rent. */
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  revision: number;
  contactReleasedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssignableAgent {
  id: string;
  employeeCode: string;
  displayName: string;
}

export type VisitTimeProposalStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "SUPERSEDED" | "EXPIRED";

export interface VisitTimeProposalRecord {
  id: string;
  visitRequestId: string;
  parentProposalId: string | null;
  proposedByUserId: string;
  proposedByRole: "HOUSE_OWNER" | "CLIENT";
  startAt: string;
  endAt: string;
  timezone: string;
  status: VisitTimeProposalStatus;
  expiresAt: string;
  respondingUserId: string | null;
  respondingRole: "HOUSE_OWNER" | "CLIENT" | null;
  respondedAt: string | null;
  responseReason: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export const getMyVisits = (signal: AbortSignal | null = null) =>
  apiRequest<{ visits: VisitRecord[] }>("/visits/mine", { signal });

export const requestPropertyVisit = (
  propertyId: string,
  selection?: { slotId: string; expectedSlotRevision: number },
) =>
  apiRequest<{ visit: VisitRecord }>("/visits", {
    method: "POST",
    body: JSON.stringify({ propertyId, ...selection }),
  });

export const withdrawVisit = (visitId: string) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${visitId}/withdraw`, { method: "POST" });

export const recordClientBookingIntent = (visitId: string) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${visitId}/booking-intent`, { method: "POST" });

export const getStaffVisits = (status?: VisitStatus, signal: AbortSignal | null = null) =>
  apiRequest<{ visits: VisitRecord[] }>(`/visits/staff${status ? `?status=${encodeURIComponent(status)}` : ""}`, {
    signal,
  });

export const getAssignableAgents = (signal: AbortSignal | null = null) =>
  apiRequest<{ agents: AssignableAgent[] }>("/visits/assignable-agents", { signal });

export const confirmVisitDate = (input: {
  visitId: string;
  scheduledFor: string;
  expectedAvailabilityRevision: number;
  reason: string;
}) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/confirm-date`, {
    method: "POST",
    body: JSON.stringify({
      scheduledFor: input.scheduledFor,
      expectedAvailabilityRevision: input.expectedAvailabilityRevision,
      reason: input.reason,
    }),
  });

export const updateVisitAvailability = (input: {
  visitId: string;
  timezone: string;
  windows: Array<{ startAt: string; endAt: string }>;
  expectedRevision: number;
}) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/availability`, {
    method: "PATCH",
    body: JSON.stringify({
      timezone: input.timezone,
      windows: input.windows,
      expectedRevision: input.expectedRevision,
    }),
  });

/** Client-only: fixes the schedule to a slot inside a window the Owner published. */
export const confirmVisitTime = (input: {
  visitId: string;
  scheduledFor: string;
  expectedAvailabilityRevision: number;
}) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/confirm-time`, {
    method: "POST",
    body: JSON.stringify({
      scheduledFor: input.scheduledFor,
      expectedAvailabilityRevision: input.expectedAvailabilityRevision,
    }),
  });

export const assignVisitAgent = (input: {
  visitId: string;
  agentProfileId: string;
  expectedAssignmentRevision: number;
  reason: string;
}) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/assign-agent`, {
    method: "POST",
    body: JSON.stringify({
      agentProfileId: input.agentProfileId,
      expectedAssignmentRevision: input.expectedAssignmentRevision,
      reason: input.reason,
    }),
  });

export const reassignVisitAgent = (input: {
  visitId: string;
  agentProfileId: string;
  expectedAssignmentRevision: number;
  reason: string;
}) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/reassign-agent`, {
    method: "POST",
    body: JSON.stringify({
      agentProfileId: input.agentProfileId,
      expectedAssignmentRevision: input.expectedAssignmentRevision,
      reason: input.reason,
    }),
  });

export const markVisitVisited = (input: { visitId: string; reason: string }) =>
  apiRequest<{ visit: VisitRecord }>(`/visits/${input.visitId}/mark-visited`, {
    method: "POST",
    body: JSON.stringify({ reason: input.reason }),
  });

export const recordVisitOutcome = (input: {
  visitId: string;
  outcome: "DEAL_SUCCESSFUL" | "DEAL_FAILED";
  reason: string;
  agreedRentAmountMinor?: number;
}) =>
  apiRequest<{ visit: VisitRecord; deal: DealRecord | null }>(`/visits/${input.visitId}/outcome`, {
    method: "POST",
    body: JSON.stringify({
      outcome: input.outcome,
      reason: input.reason,
      ...(input.agreedRentAmountMinor !== undefined ? { agreedRentAmountMinor: input.agreedRentAmountMinor } : {}),
    }),
  });

export const getVisitTimeProposals = (visitId: string, signal: AbortSignal | null = null) =>
  apiRequest<{ proposals: VisitTimeProposalRecord[] }>(`/visits/${visitId}/proposals`, { signal });

export const createVisitTimeProposal = (input: {
  visitId: string;
  startAt: string;
  endAt: string;
  timezone: string;
  expectedVisitRevision: number;
}) =>
  apiRequest<{ proposal: VisitTimeProposalRecord }>(`/visits/${input.visitId}/proposals`, {
    method: "POST",
    body: JSON.stringify({
      startAt: input.startAt,
      endAt: input.endAt,
      timezone: input.timezone,
      expectedVisitRevision: input.expectedVisitRevision,
    }),
  });

export type RespondToVisitTimeProposalInput = {
  visitId: string;
  proposalId: string;
  expectedProposalRevision: number;
  expectedVisitRevision: number;
} & (
  | { action: "ACCEPT" }
  | { action: "REJECT"; reason: string }
  | { action: "COUNTER"; reason: string; proposal: { startAt: string; endAt: string; timezone: string } }
);

export const respondToVisitTimeProposal = (input: RespondToVisitTimeProposalInput) =>
  apiRequest<{
    proposal: VisitTimeProposalRecord;
    createdProposal: VisitTimeProposalRecord | null;
    visit: VisitRecord;
  }>(`/visits/${input.visitId}/proposals/${input.proposalId}/respond`, {
    method: "POST",
    body: JSON.stringify(
      input.action === "ACCEPT"
        ? {
            action: "ACCEPT",
            expectedProposalRevision: input.expectedProposalRevision,
            expectedVisitRevision: input.expectedVisitRevision,
          }
        : input.action === "REJECT"
          ? {
              action: "REJECT",
              reason: input.reason,
              expectedProposalRevision: input.expectedProposalRevision,
              expectedVisitRevision: input.expectedVisitRevision,
            }
          : {
              action: "COUNTER",
              reason: input.reason,
              proposal: input.proposal,
              expectedProposalRevision: input.expectedProposalRevision,
              expectedVisitRevision: input.expectedVisitRevision,
            },
    ),
  });

export const getMyDeals = (signal: AbortSignal | null = null) =>
  apiRequest<{ deals: DealRecord[] }>("/deals/mine", { signal });

export const getStaffDeals = (signal: AbortSignal | null = null) =>
  apiRequest<{ deals: DealRecord[] }>("/deals/staff", { signal });
