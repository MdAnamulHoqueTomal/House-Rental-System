interface VisitViewInput {
  _id: { toString(): string };
  propertyId: { toString(): string };
  ownerUserId: { toString(): string };
  clientUserId: { toString(): string };
  status: string;
  propertyAvailability?: "AVAILABLE" | "RESERVED";
  /** Status of the Deal a successful visit produced; null when there is no Deal. */
  dealStatus?: string | null;
  requestedAt: Date;
  viewingSlotId?: { toString(): string } | null;
  viewingSlotSeatReleasedAt?: Date | null;
  scheduledFor: Date | null;
  dateConfirmedAt: Date | null;
  clientAvailability?: ParticipantAvailabilityViewInput | null;
  ownerAvailability?: ParticipantAvailabilityViewInput | null;
  availabilityRevision?: number;
  availabilityCandidates?: AvailabilityWindowViewInput[];
  availabilityCandidateMeta?: { cap: number; truncated: boolean; slotMinutes: number };
  assignedAgentProfileId: { toString(): string } | null;
  agentAssignedAt: Date | null;
  assignmentRevision?: number;
  visitedAt: Date | null;
  clientBookingIntentAt?: Date | null;
  officialOutcome: string | null;
  outcomeRecordedAt: Date | null;
  withdrawnAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Presents participant-safe visit workflow data without staff notes or private identity fields. */
export function presentVisit(visit: VisitViewInput) {
  return {
    id: String(visit._id),
    propertyId: String(visit.propertyId),
    ownerId: String(visit.ownerUserId),
    clientId: String(visit.clientUserId),
    status: visit.status,
    propertyAvailability: visit.propertyAvailability,
    dealStatus: visit.dealStatus ?? null,
    requestedAt: visit.requestedAt,
    viewingSlotId: visit.viewingSlotId ? String(visit.viewingSlotId) : null,
    viewingSlotSeatReleasedAt: visit.viewingSlotSeatReleasedAt ?? null,
    scheduledFor: visit.scheduledFor,
    dateConfirmedAt: visit.dateConfirmedAt,
    clientAvailability: presentAvailability(visit.clientAvailability),
    ownerAvailability: presentAvailability(visit.ownerAvailability),
    availabilityRevision: visit.availabilityRevision ?? 0,
    availabilityCandidates: (visit.availabilityCandidates ?? []).map(presentAvailabilityWindow),
    availabilityCandidateMeta: visit.availabilityCandidateMeta ?? { cap: 500, truncated: false, slotMinutes: 30 },
    assignedAgentProfileId: visit.assignedAgentProfileId ? String(visit.assignedAgentProfileId) : null,
    agentAssignedAt: visit.agentAssignedAt,
    assignmentRevision: visit.assignmentRevision ?? 0,
    visitedAt: visit.visitedAt,
    clientBookingIntentAt: visit.clientBookingIntentAt ?? null,
    officialOutcome: visit.officialOutcome,
    outcomeRecordedAt: visit.outcomeRecordedAt,
    withdrawnAt: visit.withdrawnAt,
    createdAt: visit.createdAt,
    updatedAt: visit.updatedAt,
  };
}

interface AvailabilityWindowViewInput {
  startAt: Date;
  endAt: Date;
}

interface ParticipantAvailabilityViewInput {
  timezone: string;
  windows: AvailabilityWindowViewInput[];
  updatedAt: Date;
}

function presentAvailability(availability: ParticipantAvailabilityViewInput | null | undefined) {
  if (!availability) return null;
  return {
    timezone: availability.timezone,
    windows: availability.windows.map(presentAvailabilityWindow),
    updatedAt: availability.updatedAt,
  };
}

function presentAvailabilityWindow(window: AvailabilityWindowViewInput) {
  return { startAt: window.startAt, endAt: window.endAt };
}
