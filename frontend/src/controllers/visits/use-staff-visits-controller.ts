import type { VisitStatus } from "@rental/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useAuthContext } from "../../app/AuthContext";
import {
  assignVisitAgent,
  confirmVisitDate,
  getAssignableAgents,
  getStaffVisits,
  markVisitVisited,
  recordVisitOutcome,
  reassignVisitAgent,
  type VisitRecord,
} from "../../models/api/visit.api";
import { queryKeys } from "../../models/query-keys";
import { ApiRequestError } from "../../models/api/api-client";
import { visitErrorMessage } from "./use-my-visits-controller";

export type StaffVisitAction =
  "CONFIRM_DATE" | "ASSIGN_AGENT" | "REASSIGN_AGENT" | "MARK_VISITED" | "DEAL_SUCCESSFUL" | "DEAL_FAILED";
export type StaffVisitRecord = VisitRecord;

/** Coordinates permission-aware staff visit queues and canonical state transitions. */
export function useStaffVisitsController() {
  const { user } = useAuthContext();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<VisitStatus | undefined>();
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [action, setAction] = useState<StaffVisitAction | null>(null);
  const [reason, setReason] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [agentProfileId, setAgentProfileId] = useState("");
  const [agreedRent, setAgreedRent] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const canAssignAgent = user?.role === "SUPER_ADMIN" || user?.permissions.includes("AGENT_ASSIGNMENT") === true;
  const visits = useQuery({
    queryKey: queryKeys.visits.staff(status),
    queryFn: ({ signal }) => getStaffVisits(status, signal),
  });
  const agents = useQuery({
    queryKey: queryKeys.visits.assignableAgents(),
    queryFn: ({ signal }) => getAssignableAgents(signal),
    enabled: canAssignAgent,
  });
  const transition = useMutation({
    mutationFn: async () => {
      if (!selectedVisitId || !action) throw new Error("No visit action selected.");
      const trimmedReason = reason.trim();
      if (trimmedReason.length < 3) throw new Error("Enter a clear operational reason of at least three characters.");
      if (action === "CONFIRM_DATE") {
        const date = new Date(scheduledFor);
        if (!scheduledFor || Number.isNaN(date.getTime()) || date <= new Date()) {
          throw new Error("Choose a valid future date and time.");
        }
        const selectedVisit = visits.data?.visits.find((v) => v.id === selectedVisitId);
        const selectedCandidate = selectedVisit?.availabilityCandidates.find(
          (candidate) => candidate.startAt === scheduledFor,
        );
        if (!selectedCandidate) {
          throw new Error("Select one of the current mutual availability slots.");
        }
        const revision = selectedVisit?.availabilityRevision ?? 0;
        return confirmVisitDate({
          visitId: selectedVisitId,
          scheduledFor: selectedCandidate.startAt,
          expectedAvailabilityRevision: revision,
          reason: trimmedReason,
        });
      }
      if (action === "ASSIGN_AGENT" || action === "REASSIGN_AGENT") {
        if (!agentProfileId) throw new Error("Choose an available Agent.");
        const selectedVisit = visits.data?.visits.find((visit) => visit.id === selectedVisitId);
        const input = {
          visitId: selectedVisitId,
          agentProfileId,
          expectedAssignmentRevision: selectedVisit?.assignmentRevision ?? 0,
          reason: trimmedReason,
        };
        return action === "ASSIGN_AGENT" ? assignVisitAgent(input) : reassignVisitAgent(input);
      }
      if (action === "MARK_VISITED") {
        return markVisitVisited({ visitId: selectedVisitId, reason: trimmedReason });
      }
      if (action === "DEAL_FAILED") {
        return recordVisitOutcome({ visitId: selectedVisitId, outcome: action, reason: trimmedReason });
      }
      const agreedRentAmountMinor = takaToMinor(agreedRent);
      if (agreedRentAmountMinor === null) {
        throw new Error("Enter a valid positive agreed rent in BDT.");
      }
      return recordVisitOutcome({
        visitId: selectedVisitId,
        outcome: action,
        reason: trimmedReason,
        agreedRentAmountMinor,
      });
    },
    onSuccess: async () => {
      closeAction();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.visits.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.deals.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.properties.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
      ]);
    },
    onError: (error) => setValidationError(staffVisitActionErrorMessage(action, error)),
  });

  function openAction(visitId: string, nextAction: StaffVisitAction) {
    setSelectedVisitId(visitId);
    setAction(nextAction);
    setReason("");
    setScheduledFor("");
    setAgentProfileId("");
    setAgreedRent("");
    setValidationError(null);
    transition.reset();
  }

  function closeAction() {
    setSelectedVisitId(null);
    setAction(null);
    setValidationError(null);
  }

  return {
    user,
    visits,
    agents,
    status,
    setStatus,
    selectedVisitId,
    action,
    reason,
    setReason,
    scheduledFor,
    setScheduledFor,
    agentProfileId,
    setAgentProfileId,
    agreedRent,
    setAgreedRent,
    validationError,
    transition,
    openAction,
    closeAction,
  };
}

/** Converts protected staff-transition failures into precise, safe next steps. */
export function staffVisitActionErrorMessage(action: StaffVisitAction | null, error: unknown) {
  if (!(error instanceof ApiRequestError)) {
    return error instanceof Error && error.name === "Error"
      ? error.message
      : "The visit action could not be completed. Please try again.";
  }
  switch (error.error.code) {
    case "AGENT_NOT_ASSIGNABLE":
      return "This Agent is no longer active or eligible for assignment. Refresh the Agent list and choose another Agent.";
    case "VISIT_TRANSITION_CONFLICT":
      return action === "ASSIGN_AGENT"
        ? "This visit is no longer waiting for an Agent assignment. Refresh the queue before trying again."
        : "This visit changed while you were working. Refresh the queue before trying again.";
    case "PROPERTY_UNAVAILABLE":
      return "This property is now reserved or unavailable, so the visit cannot advance.";
    case "PROPERTY_ALREADY_BOOKED":
      return "Sorry, this property is no longer available. Another client has already booked it.";
    case "FORBIDDEN":
      return "Your account does not have the required staff permission for this action.";
    case "NOT_FOUND":
      return "This visit no longer exists or is no longer available to your account. Refresh the queue.";
    default:
      return visitErrorMessage(error);
  }
}

function takaToMinor(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000_000) return null;
  return Math.round(amount * 100);
}
