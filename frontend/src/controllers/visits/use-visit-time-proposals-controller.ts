import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "../../models/api/api-client";
import {
  createVisitTimeProposal,
  getVisitTimeProposals,
  respondToVisitTimeProposal,
  type RespondToVisitTimeProposalInput,
  type VisitTimeProposalRecord,
} from "../../models/api/visit.api";
import { queryKeys } from "../../models/query-keys";

export type { VisitTimeProposalRecord };

/** Coordinates the negotiation history and propose/respond actions for one visit request. */
export function useVisitTimeProposalsController(visitId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const proposals = useQuery({
    queryKey: queryKeys.visits.proposals(visitId),
    queryFn: ({ signal }) => getVisitTimeProposals(visitId, signal),
    enabled,
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.visits.proposals(visitId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.visits.mine() }),
    ]);
  };

  const propose = useMutation({
    mutationFn: createVisitTimeProposal,
    onSuccess: invalidate,
  });

  const respond = useMutation({
    mutationFn: (input: RespondToVisitTimeProposalInput) => respondToVisitTimeProposal(input),
    onSuccess: invalidate,
  });

  return {
    proposals,
    propose,
    respond,
    proposeError: propose.isError ? visitTimeProposalErrorMessage(propose.error) : null,
    respondError: respond.isError ? visitTimeProposalErrorMessage(respond.error) : null,
  };
}

export function visitTimeProposalErrorMessage(error: unknown) {
  if (!(error instanceof ApiRequestError)) return "The negotiation action could not be completed. Please try again.";
  switch (error.error.code) {
    case "VISIT_TIME_PROPOSAL_ALREADY_PENDING":
      return "This visit already has a pending alternate-time proposal.";
    case "VISIT_TIME_PROPOSAL_LOCKED":
      return "Alternate-time negotiation is only available while the visit is pending confirmation.";
    case "VISIT_TIME_PROPOSAL_STALE":
      return "This proposal changed. Refresh and try again.";
    case "VISIT_TIME_PROPOSAL_EXPIRED":
      return "This proposal has expired.";
    case "VISIT_TIME_PROPOSAL_LIMIT_REACHED":
      return "This visit has reached its maximum number of alternate-time actions.";
    case "VISIT_TIME_PROPOSAL_TOO_SOON":
      return "Proposed times must allow enough advance notice before they start.";
    case "VISIT_TIME_PROPOSAL_SELF_ACTION":
      return "You cannot respond to your own proposal.";
    case "VISIT_AVAILABILITY_STALE":
      return "Visit availability changed. Refresh the visit before trying again.";
    case "PROPERTY_UNAVAILABLE":
      return "This property is already reserved or no longer available.";
    case "FORBIDDEN":
      return "Your account does not have permission for this action.";
    default:
      return error.error.message;
  }
}
