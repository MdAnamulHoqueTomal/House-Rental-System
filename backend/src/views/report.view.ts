import type {
  BookingDetailReportRowDto,
  ClientOrOwnerReportRowDto,
  CurrencyCode,
  DealStatus,
  RevenueReportRowDto,
  VisitReportRowDto,
  VisitStatus,
} from "@rental/contracts";

interface ObjectIdLike {
  toString(): string;
}

export interface VisitReportRowInput {
  visitId: ObjectIdLike;
  propertyId: ObjectIdLike;
  propertyTitle: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  status: VisitStatus;
  requestedAt: Date;
  scheduledFor: Date | null;
  visitedAt: Date | null;
  officialOutcome: "DEAL_SUCCESSFUL" | "DEAL_FAILED" | null;
}

export function presentVisitReportRow(row: VisitReportRowInput): VisitReportRowDto {
  return {
    visitId: row.visitId.toString(),
    propertyId: row.propertyId.toString(),
    propertyTitle: row.propertyTitle,
    ownerDisplayName: row.ownerDisplayName,
    clientDisplayName: row.clientDisplayName,
    status: row.status,
    requestedAt: row.requestedAt.toISOString(),
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    visitedAt: row.visitedAt ? row.visitedAt.toISOString() : null,
    officialOutcome: row.officialOutcome,
  };
}

export interface RevenueReportRowInput {
  dealId: ObjectIdLike;
  propertyId: ObjectIdLike;
  propertyTitle: string;
  ownerDisplayName: string;
  currency: CurrencyCode;
  rentCollectedAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  confirmedAt: Date;
}

export function presentRevenueReportRow(row: RevenueReportRowInput): RevenueReportRowDto {
  return {
    dealId: row.dealId.toString(),
    propertyId: row.propertyId.toString(),
    propertyTitle: row.propertyTitle,
    ownerDisplayName: row.ownerDisplayName,
    currency: row.currency,
    rentCollectedAmountMinor: row.rentCollectedAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    confirmedAt: row.confirmedAt.toISOString(),
  };
}

export interface ClientOrOwnerReportRowInput {
  userId: ObjectIdLike;
  displayName: string;
  email: string;
  role: "CLIENT" | "HOUSE_OWNER";
  status: string;
  verificationStatus: string | null;
  createdAt: Date;
}

export function presentClientOrOwnerReportRow(row: ClientOrOwnerReportRowInput): ClientOrOwnerReportRowDto {
  return {
    userId: row.userId.toString(),
    displayName: row.displayName,
    email: row.email,
    role: row.role,
    status: row.status,
    verificationStatus: row.verificationStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface BookingDetailReportRowInput {
  dealId: ObjectIdLike;
  propertyId: ObjectIdLike;
  propertyTitle: string;
  propertyAddress: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  agentDisplayName: string | null;
  status: DealStatus;
  currency: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  visitedAt: Date | null;
  contactReleasedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
}

export function presentBookingDetailReportRow(row: BookingDetailReportRowInput): BookingDetailReportRowDto {
  return {
    dealId: row.dealId.toString(),
    propertyId: row.propertyId.toString(),
    propertyTitle: row.propertyTitle,
    propertyAddress: row.propertyAddress,
    ownerDisplayName: row.ownerDisplayName,
    clientDisplayName: row.clientDisplayName,
    agentDisplayName: row.agentDisplayName,
    status: row.status,
    currency: row.currency,
    agreedRentAmountMinor: row.agreedRentAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    visitedAt: row.visitedAt ? row.visitedAt.toISOString() : null,
    contactReleasedAt: row.contactReleasedAt ? row.contactReleasedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    createdAt: row.createdAt.toISOString(),
  };
}
