import {
  PLATFORM_POLICY,
  type ReportMetaDto,
  type SuperAdminReportListQueryDto,
  type SuperAdminReportQueryDto,
  type SuperAdminReportType,
} from "@rental/contracts";
import { Types } from "mongoose";

import type { AuthenticatedUser } from "../types/express.js";
import { listBookingsDrilldown } from "../repositories/analytics.repository.js";
import { appendAuditLog } from "../repositories/audit.repository.js";
import { earliestPropertyViewDateKey } from "../repositories/property-view.repository.js";
import {
  listBookingDetailsReport,
  listClientsAndOwnersReport,
  listRevenueReport,
  listVisitsReport,
} from "../repositories/report.repository.js";
import {
  normalizedRangeEcho,
  resolveAnalyticsRangeUtc,
  type ResolvedAnalyticsRange,
} from "../utils/analytics-range.js";
import { hashIdentifier } from "../utils/crypto.js";
import { HttpError } from "../utils/http-error.js";
import { presentBookingDrilldownRow } from "../views/analytics.view.js";
import {
  presentBookingDetailReportRow,
  presentClientOrOwnerReportRow,
  presentRevenueReportRow,
  presentVisitReportRow,
} from "../views/report.view.js";

export interface ReportActionMeta {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

const MAX_EXPORT_ROWS = PLATFORM_POLICY.reports.maximumExportRows;

async function fetchReportRows(
  reportType: SuperAdminReportType,
  startAt: Date,
  endAt: Date,
  page: number,
  limit: number,
) {
  switch (reportType) {
    case "BOOKINGS": {
      const { bookings, total } = await listBookingsDrilldown(startAt, endAt, page, limit);
      return {
        rows: bookings.map(presentBookingDrilldownRow),
        total,
        currencies: uniqueCurrencies(bookings.map((row) => row.currency)),
      };
    }
    case "VISITS_AND_VIEWS": {
      const { visits, total } = await listVisitsReport(startAt, endAt, page, limit);
      return { rows: visits.map(presentVisitReportRow), total, currencies: [] };
    }
    case "REVENUE": {
      const { entries, total } = await listRevenueReport(startAt, endAt, page, limit);
      return {
        rows: entries.map(presentRevenueReportRow),
        total,
        currencies: uniqueCurrencies(entries.map((row) => row.currency)),
      };
    }
    case "CLIENTS_AND_OWNERS": {
      const { users, total } = await listClientsAndOwnersReport(startAt, endAt, page, limit);
      return { rows: users.map(presentClientOrOwnerReportRow), total, currencies: [] };
    }
    case "BOOKING_DETAILS": {
      const { bookings, total } = await listBookingDetailsReport(startAt, endAt, page, limit);
      return {
        rows: bookings.map(presentBookingDetailReportRow),
        total,
        currencies: uniqueCurrencies(bookings.map((row) => row.currency)),
      };
    }
  }
}

function uniqueCurrencies<T>(values: T[]): T[] {
  return [...new Set(values)];
}

async function buildMeta(
  reportType: SuperAdminReportType,
  resolved: ResolvedAnalyticsRange,
  currencies: string[],
  rowCount: number,
): Promise<ReportMetaDto> {
  const dataAvailableFrom = reportType === "VISITS_AND_VIEWS" ? await earliestPropertyViewDateKey() : null;
  return {
    reportType,
    generatedAt: new Date().toISOString(),
    range: normalizedRangeEcho(resolved),
    filters: { reportType },
    dataAvailableFrom,
    currencies: currencies as ReportMetaDto["currencies"],
    schemaVersion: PLATFORM_POLICY.reports.schemaVersion,
    rowCount,
  };
}

/** On-screen, paginated report view. Reuses the exact same query services the export uses. */
export async function getSuperAdminReportList(query: SuperAdminReportListQueryDto) {
  const resolved = resolveAnalyticsRangeUtc(query.range);
  const { rows, total, currencies } = await fetchReportRows(
    query.reportType,
    resolved.startAt,
    resolved.endAt,
    query.page,
    query.limit,
  );
  return {
    meta: await buildMeta(query.reportType, resolved, currencies, total),
    page: query.page,
    limit: query.limit,
    rows,
  };
}

/**
 * Bounded, synchronous report export. Fetches at most `MAX_EXPORT_ROWS` and rejects — before any
 * PDF bytes are generated — when the true total exceeds that cap, rather than silently truncating.
 * Audits the actor, report type, range, schema version, and row count — never row contents.
 */
export async function getSuperAdminReportExport(
  actor: AuthenticatedUser,
  query: SuperAdminReportQueryDto,
  meta: ReportActionMeta,
) {
  const resolved = resolveAnalyticsRangeUtc(query.range);
  const { rows, total, currencies } = await fetchReportRows(
    query.reportType,
    resolved.startAt,
    resolved.endAt,
    1,
    MAX_EXPORT_ROWS,
  );
  if (total > MAX_EXPORT_ROWS) {
    throw new HttpError(
      422,
      "REPORT_EXPORT_ROW_LIMIT_EXCEEDED",
      `This report has ${total} rows, which exceeds the ${MAX_EXPORT_ROWS}-row synchronous export limit. Narrow the range and try again.`,
    );
  }
  const reportMeta = await buildMeta(query.reportType, resolved, currencies, total);

  await appendAuditLog({
    actorUserId: new Types.ObjectId(actor.id),
    actorRole: actor.role,
    action: "SUPER_ADMIN_REPORT_EXPORTED",
    targetType: "Report",
    targetId: query.reportType,
    requestId: meta.requestId,
    ipHash: hashIdentifier(meta.ipAddress),
    userAgentSummary: meta.userAgent.slice(0, 300),
    reason: `Exported the ${query.reportType} report as PDF.`,
    safeAfter: {
      reportType: query.reportType,
      range: reportMeta.range,
      schemaVersion: reportMeta.schemaVersion,
      rowCount: reportMeta.rowCount,
    },
  });

  return { meta: reportMeta, rows };
}
