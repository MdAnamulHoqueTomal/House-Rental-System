interface VisitTimeProposalViewInput {
  _id: { toString(): string };
  visitRequestId: { toString(): string };
  parentProposalId: { toString(): string } | null;
  proposedByUserId: { toString(): string };
  proposedByRole: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  status: string;
  expiresAt: Date;
  respondingUserId: { toString(): string } | null;
  respondingRole: string | null;
  respondedAt: Date | null;
  responseReason: string | null;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Presents participant-safe negotiation history without internal actor metadata beyond role/identity already visible to both sides. */
export function presentVisitTimeProposal(proposal: VisitTimeProposalViewInput) {
  return {
    id: String(proposal._id),
    visitRequestId: String(proposal.visitRequestId),
    parentProposalId: proposal.parentProposalId ? String(proposal.parentProposalId) : null,
    proposedByUserId: String(proposal.proposedByUserId),
    proposedByRole: proposal.proposedByRole,
    startAt: proposal.startAt,
    endAt: proposal.endAt,
    timezone: proposal.timezone,
    status: proposal.status,
    expiresAt: proposal.expiresAt,
    respondingUserId: proposal.respondingUserId ? String(proposal.respondingUserId) : null,
    respondingRole: proposal.respondingRole,
    respondedAt: proposal.respondedAt,
    responseReason: proposal.responseReason,
    revision: proposal.revision,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
  };
}
