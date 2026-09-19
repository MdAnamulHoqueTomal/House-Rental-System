import { superAdminAnalyticsDrilldownQuerySchema, superAdminAnalyticsQuerySchema } from "@rental/contracts";
import { z } from "zod";

/**
 * Query params arrive flat and string-typed (e.g. `?kind=MONTH&month=2026-01`). This rebuilds the
 * nested, typed shape the shared contract range schema expects, so both the on-screen query and any
 * future export reuse the exact same `analyticsRangeSchema` validation with no risk of drift.
 */
export function buildRangeInput(query: Record<string, unknown>) {
  const kind = query.kind;
  if (kind === "MONTH") return { kind, month: query.month };
  if (kind === "YEAR") return { kind, year: query.year !== undefined ? Number(query.year) : query.year };
  if (kind === "CUSTOM") return { kind, startDate: query.startDate, endDate: query.endDate };
  return { kind };
}

function buildAnalyticsQueryInput(raw: unknown) {
  const query = (raw ?? {}) as Record<string, unknown>;
  return {
    range: buildRangeInput(query),
    timezone: query.timezone,
    topLimit: query.topLimit !== undefined ? Number(query.topLimit) : undefined,
  };
}

/** Validates the aggregate-only analytics summary query. */
export const analyticsSummaryQuerySchema = z.preprocess(buildAnalyticsQueryInput, superAdminAnalyticsQuerySchema);

/** Validates the paginated identity/financial booking drill-down query. */
export const analyticsDrilldownQuerySchema = z.preprocess((raw) => {
  const query = (raw ?? {}) as Record<string, unknown>;
  return {
    ...buildAnalyticsQueryInput(raw),
    page: query.page !== undefined ? Number(query.page) : undefined,
    limit: query.limit !== undefined ? Number(query.limit) : undefined,
  };
}, superAdminAnalyticsDrilldownQuerySchema);
