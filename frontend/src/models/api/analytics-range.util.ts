import type { AnalyticsRangeDto } from "@rental/contracts";

/** Flattens the shared discriminated-union range contract into query-string params. */
export function rangeQueryParams(range: AnalyticsRangeDto): Record<string, string> {
  if (range.kind === "MONTH") return { kind: "MONTH", month: range.month };
  if (range.kind === "YEAR") return { kind: "YEAR", year: String(range.year) };
  return { kind: "CUSTOM", startDate: range.startDate, endDate: range.endDate };
}
