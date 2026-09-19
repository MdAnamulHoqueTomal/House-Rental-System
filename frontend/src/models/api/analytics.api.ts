import type {
  AnalyticsRangeDto,
  SuperAdminAnalyticsDrilldownDto,
  SuperAdminAnalyticsSummaryDto,
} from "@rental/contracts";
import { PLATFORM_POLICY } from "@rental/contracts";

import { rangeQueryParams } from "./analytics-range.util";
import { apiRequest } from "./api-client";

/** Aggregate-only platform analytics for one normalized date range — no participant identity data. */
export function getSuperAdminAnalyticsSummary(
  range: AnalyticsRangeDto,
  topLimit: number,
  signal: AbortSignal | null = null,
) {
  const parameters = new URLSearchParams({
    ...rangeQueryParams(range),
    timezone: PLATFORM_POLICY.reporting.timezone,
    topLimit: String(topLimit),
  });
  return apiRequest<SuperAdminAnalyticsSummaryDto>(`/super-admin/analytics/summary?${parameters.toString()}`, {
    signal,
  });
}

/** Paginated identity/financial booking drill-down — Super Admin only. */
export function getSuperAdminAnalyticsBookingsDrilldown(
  range: AnalyticsRangeDto,
  page: number,
  limit: number,
  signal: AbortSignal | null = null,
) {
  const parameters = new URLSearchParams({
    ...rangeQueryParams(range),
    timezone: PLATFORM_POLICY.reporting.timezone,
    page: String(page),
    limit: String(limit),
  });
  return apiRequest<SuperAdminAnalyticsDrilldownDto>(`/super-admin/analytics/bookings?${parameters.toString()}`, {
    signal,
  });
}
