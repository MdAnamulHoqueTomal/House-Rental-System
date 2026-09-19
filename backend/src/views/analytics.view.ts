import type {
  AnalyticsBookingDrilldownRowDto,
  AnalyticsTopPropertyDto,
  CurrencyAmountDto,
  CurrencyCode,
  DealStatus,
  SuperAdminAnalyticsSummaryDto,
} from "@rental/contracts";

import { normalizedRangeEcho, type ResolvedAnalyticsRange } from "../utils/analytics-range.js";

interface ObjectIdLike {
  toString(): string;
}

interface DealRangeBreakdownInput {
  totalBookings: number;
  propertiesBooked: number;
  statusCounts: Partial<Record<DealStatus, number>>;
}

interface TopPropertyInput {
  propertyId: ObjectIdLike;
  title: string;
  ownerId: ObjectIdLike;
  count: number;
}

interface CurrencyAmountInput {
  currency: CurrencyCode;
  amountMinor: number;
}

interface CurrencyLedgerTotalsInput {
  rentCollectedByCurrency: CurrencyAmountInput[];
  commissionByCurrency: CurrencyAmountInput[];
  ownerPayoutByCurrency: CurrencyAmountInput[];
}

interface RoleGrowthInput {
  totalAllTime: number;
  newInRange: number;
}

export interface SuperAdminAnalyticsSummaryInput {
  resolved: ResolvedAnalyticsRange;
  propertiesListed: number;
  dealBreakdown: DealRangeBreakdownInput;
  mostBookedProperties: TopPropertyInput[];
  visitRequests: number;
  completedPropertyVisits: number;
  recordedPropertyViews: number;
  propertyViewsDataAvailableFrom: string | null;
  mostViewedProperties: TopPropertyInput[];
  ledgerTotals: CurrencyLedgerTotalsInput;
  clients: RoleGrowthInput;
  owners: RoleGrowthInput;
}

export interface BookingDrilldownRowInput {
  dealId: ObjectIdLike;
  propertyId: ObjectIdLike;
  propertyTitle: string;
  ownerDisplayName: string;
  clientDisplayName: string;
  status: DealStatus;
  currency: CurrencyCode;
  agreedRentAmountMinor: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
  createdAt: Date;
}

function presentTopProperty(entry: TopPropertyInput, rank: number): AnalyticsTopPropertyDto {
  return {
    rank,
    propertyId: entry.propertyId.toString(),
    title: entry.title,
    ownerId: entry.ownerId.toString(),
    count: entry.count,
  };
}

function presentCurrencyAmounts(rows: CurrencyAmountInput[]): CurrencyAmountDto[] {
  return rows.map((row) => ({ currency: row.currency, amountMinor: row.amountMinor }));
}

/** Builds the Super Admin analytics summary DTO from independently fetched, bounded aggregation results. */
export function presentSuperAdminAnalyticsSummary(
  input: SuperAdminAnalyticsSummaryInput,
): SuperAdminAnalyticsSummaryDto {
  const { statusCounts } = input.dealBreakdown;
  return {
    range: normalizedRangeEcho(input.resolved),
    propertiesListed: input.propertiesListed,
    propertiesBooked: input.dealBreakdown.propertiesBooked,
    totalBookings: input.dealBreakdown.totalBookings,
    pendingBookings: statusCounts.AWAITING_PAYMENT ?? 0,
    successfulBookings:
      (statusCounts.PAYMENT_CONFIRMED ?? 0) + (statusCounts.CONTACT_RELEASED ?? 0) + (statusCounts.COMPLETED ?? 0),
    cancelledBookings: statusCounts.CANCELLED ?? 0,
    legacyNotStartedBookings: statusCounts.NOT_STARTED ?? 0,
    visitRequests: input.visitRequests,
    completedPropertyVisits: input.completedPropertyVisits,
    recordedPropertyViews: input.recordedPropertyViews,
    propertyViewsDataAvailableFrom: input.propertyViewsDataAvailableFrom,
    grossRentCollected: presentCurrencyAmounts(input.ledgerTotals.rentCollectedByCurrency),
    platformCommissionRevenue: presentCurrencyAmounts(input.ledgerTotals.commissionByCurrency),
    ownerPayableLiability: presentCurrencyAmounts(input.ledgerTotals.ownerPayoutByCurrency),
    clients: input.clients,
    owners: input.owners,
    mostViewedProperties: input.mostViewedProperties.map((entry, index) => presentTopProperty(entry, index + 1)),
    mostBookedProperties: input.mostBookedProperties.map((entry, index) => presentTopProperty(entry, index + 1)),
  };
}

export function presentBookingDrilldownRow(row: BookingDrilldownRowInput): AnalyticsBookingDrilldownRowDto {
  return {
    dealId: row.dealId.toString(),
    propertyId: row.propertyId.toString(),
    propertyTitle: row.propertyTitle,
    ownerDisplayName: row.ownerDisplayName,
    clientDisplayName: row.clientDisplayName,
    status: row.status,
    currency: row.currency,
    agreedRentAmountMinor: row.agreedRentAmountMinor,
    commissionAmountMinor: row.commissionAmountMinor,
    ownerPayoutAmountMinor: row.ownerPayoutAmountMinor,
    createdAt: row.createdAt.toISOString(),
  };
}
