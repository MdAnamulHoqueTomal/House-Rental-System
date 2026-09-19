import { superAdminReportListQuerySchema, superAdminReportQuerySchema } from "@rental/contracts";
import { z } from "zod";

import { buildRangeInput } from "./analytics.validator.js";

function buildReportQueryInput(raw: unknown) {
  const query = (raw ?? {}) as Record<string, unknown>;
  return {
    reportType: query.reportType,
    range: buildRangeInput(query),
    timezone: query.timezone,
  };
}

/** Validates the bounded PDF export query — reuses the exact same range parser as the summary/drill-down. */
export const reportExportQuerySchema = z.preprocess((raw) => {
  const query = (raw ?? {}) as Record<string, unknown>;
  return { ...buildReportQueryInput(raw), format: query.format };
}, superAdminReportQuerySchema);

/** Validates the on-screen, paginated report query. */
export const reportListQuerySchema = z.preprocess((raw) => {
  const query = (raw ?? {}) as Record<string, unknown>;
  return {
    ...buildReportQueryInput(raw),
    page: query.page !== undefined ? Number(query.page) : undefined,
    limit: query.limit !== undefined ? Number(query.limit) : undefined,
  };
}, superAdminReportListQuerySchema);
