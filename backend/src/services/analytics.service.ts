import {
  PLATFORM_POLICY,
  type SuperAdminAnalyticsDrilldownQueryDto,
  type SuperAdminAnalyticsQueryDto,
} from "@rental/contracts";

import {
  confirmedLedgerTotalsInRange,
  countCompletedVisitsInRange,
  countPropertiesListedInRange,
  countVisitRequestsInRange,
  dealRangeBreakdown,
  listBookingsDrilldown,
  topBookedProperties,
  userRoleGrowth,
} from "../repositories/analytics.repository.js";
import {
  earliestPropertyViewDateKey,
  sumPropertyViewsInRange,
  topViewedProperties,
} from "../repositories/property-view.repository.js";
import { resolveAnalyticsRangeUtc, normalizedRangeEcho } from "../utils/analytics-range.js";
import { presentBookingDrilldownRow, presentSuperAdminAnalyticsSummary } from "../views/analytics.view.js";

const DEFAULT_TOP_LIMIT = 10;

/** Assembles the platform-wide analytics summary from independent bounded aggregations run in parallel. */
export async function getSuperAdminAnalyticsSummary(query: SuperAdminAnalyticsQueryDto) {
  const resolved = resolveAnalyticsRangeUtc(query.range);
  const topLimit = Math.min(query.topLimit ?? DEFAULT_TOP_LIMIT, PLATFORM_POLICY.reporting.maximumTopResults);

  const [
    propertiesListed,
    dealBreakdown,
    mostBookedProperties,
    visitRequests,
    completedPropertyVisits,
    recordedPropertyViews,
    propertyViewsDataAvailableFrom,
    mostViewedProperties,
    ledgerTotals,
    clients,
    owners,
  ] = await Promise.all([
    countPropertiesListedInRange(resolved.startAt, resolved.endAt),
    dealRangeBreakdown(resolved.startAt, resolved.endAt),
    topBookedProperties(resolved.startAt, resolved.endAt, topLimit),
    countVisitRequestsInRange(resolved.startAt, resolved.endAt),
    countCompletedVisitsInRange(resolved.startAt, resolved.endAt),
    sumPropertyViewsInRange(resolved.startDateKey, resolved.endDateKey),
    earliestPropertyViewDateKey(),
    topViewedProperties(resolved.startDateKey, resolved.endDateKey, topLimit),
    confirmedLedgerTotalsInRange(resolved.startAt, resolved.endAt),
    userRoleGrowth("CLIENT", resolved.startAt, resolved.endAt),
    userRoleGrowth("HOUSE_OWNER", resolved.startAt, resolved.endAt),
  ]);

  return presentSuperAdminAnalyticsSummary({
    resolved,
    propertiesListed,
    dealBreakdown,
    mostBookedProperties,
    visitRequests,
    completedPropertyVisits,
    recordedPropertyViews,
    propertyViewsDataAvailableFrom,
    mostViewedProperties,
    ledgerTotals,
    clients,
    owners,
  });
}

/** Paginated identity/financial booking drill-down, reusing the same shared range resolver as the summary. */
export async function getSuperAdminAnalyticsBookingsDrilldown(query: SuperAdminAnalyticsDrilldownQueryDto) {
  const resolved = resolveAnalyticsRangeUtc(query.range);
  const { bookings, total } = await listBookingsDrilldown(resolved.startAt, resolved.endAt, query.page, query.limit);
  return {
    range: normalizedRangeEcho(resolved),
    bookings: bookings.map(presentBookingDrilldownRow),
    page: query.page,
    limit: query.limit,
    total,
  };
}
