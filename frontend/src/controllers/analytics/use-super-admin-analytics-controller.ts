import type { AnalyticsRangeDto } from "@rental/contracts";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { getSuperAdminAnalyticsBookingsDrilldown, getSuperAdminAnalyticsSummary } from "../../models/api/analytics.api";
import { queryKeys } from "../../models/query-keys";

export type AnalyticsRangeKind = AnalyticsRangeDto["kind"];

const TOP_LIMIT = 10;
const DRILLDOWN_PAGE_SIZE = 25;

interface ApiErrorEnvelope {
  error?: { code?: string };
}

/** Maps a shared analytics/reporting error code to user-facing copy. */
export function getAnalyticsErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;
  switch (code) {
    case "ANALYTICS_RANGE_IN_FUTURE":
      return "That reporting range has not started yet.";
    case "VALIDATION_FAILED":
      return "That reporting range is invalid. Check the dates and try again.";
    default:
      return "Analytics could not be loaded.";
  }
}

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayValue(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Drives the Super Admin analytics dashboard: range filters, the aggregate summary, and the booking drill-down. */
export function useSuperAdminAnalyticsController() {
  const [rangeKind, setRangeKind] = useState<AnalyticsRangeKind>("MONTH");
  const [month, setMonth] = useState(currentMonthValue());
  const [year, setYear] = useState(new Date().getFullYear());
  const [startDate, setStartDate] = useState(todayValue());
  const [endDate, setEndDate] = useState(todayValue());
  const [drilldownRequested, setDrilldownRequested] = useState(false);
  const [page, setPage] = useState(1);

  const range: AnalyticsRangeDto = useMemo(() => {
    if (rangeKind === "MONTH") return { kind: "MONTH", month };
    if (rangeKind === "YEAR") return { kind: "YEAR", year };
    return { kind: "CUSTOM", startDate, endDate };
  }, [rangeKind, month, year, startDate, endDate]);

  const summary = useQuery({
    queryKey: queryKeys.analytics.summary(range, TOP_LIMIT),
    queryFn: ({ signal }) => getSuperAdminAnalyticsSummary(range, TOP_LIMIT, signal),
  });

  const drilldown = useQuery({
    queryKey: queryKeys.analytics.bookings(range, page, DRILLDOWN_PAGE_SIZE),
    queryFn: ({ signal }) => getSuperAdminAnalyticsBookingsDrilldown(range, page, DRILLDOWN_PAGE_SIZE, signal),
    enabled: drilldownRequested,
  });

  function changeRangeKind(nextKind: AnalyticsRangeKind) {
    setRangeKind(nextKind);
    setPage(1);
  }

  return {
    rangeKind,
    setRangeKind: changeRangeKind,
    month,
    setMonth,
    year,
    setYear,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    summary,
    summaryErrorMessage: summary.error ? getAnalyticsErrorMessage(summary.error) : null,
    drilldown,
    drilldownRequested,
    requestDrilldown: () => setDrilldownRequested(true),
    drilldownErrorMessage: drilldown.error ? getAnalyticsErrorMessage(drilldown.error) : null,
    page,
    nextPage: () => setPage((current) => current + 1),
    previousPage: () => setPage((current) => Math.max(1, current - 1)),
  };
}
