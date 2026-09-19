interface DealViewInput {
  _id: { toString(): string };
  propertyId: { toString(): string };
  ownerUserId: { toString(): string };
  clientUserId: { toString(): string };
  successfulVisitId: { toString(): string };
  status: string;
  currency: string;
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  revision: number;
  contactReleasedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Presents one participant-safe Deal snapshot without internal reservation or provider fields. */
export function presentDeal(deal: DealViewInput) {
  return {
    id: String(deal._id),
    propertyId: String(deal.propertyId),
    ownerId: String(deal.ownerUserId),
    clientId: String(deal.clientUserId),
    successfulVisitId: String(deal.successfulVisitId),
    status: deal.status,
    currency: deal.currency,
    agreedRentAmountMinor: deal.agreedRentAmountMinor,
    commissionAmountMinor: deal.commissionAmountMinor,
    ownerPayoutAmountMinor: deal.ownerPayoutAmountMinor,
    revision: deal.revision,
    contactReleasedAt: deal.contactReleasedAt,
    completedAt: deal.completedAt,
    createdAt: deal.createdAt,
    updatedAt: deal.updatedAt,
  };
}
