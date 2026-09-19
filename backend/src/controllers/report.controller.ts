import type { SuperAdminReportListQueryDto, SuperAdminReportQueryDto } from "@rental/contracts";
import type { RequestHandler } from "express";

import { asyncHandler } from "../middleware/async-handler.js";
import { getSuperAdminReportExport, getSuperAdminReportList } from "../services/report.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { renderReportPdf, reportExportFilename } from "../utils/report-pdf.js";

/** On-screen, paginated Super Admin report view — reuses the same query services as the export. */
export const list: RequestHandler = asyncHandler(async (request, response) => {
  const query = response.locals.validatedQuery as SuperAdminReportListQueryDto;
  const result = await getSuperAdminReportList(query);
  response.json(successEnvelope(result));
});

/** Sends a bounded PDF export and audits the request — never the exported row contents. */
export const exportPdf: RequestHandler = asyncHandler(async (request, response) => {
  const query = response.locals.validatedQuery as SuperAdminReportQueryDto;
  const { meta, rows } = await getSuperAdminReportExport(request.authenticatedUser!, query, {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  });

  // Rendered fully before any byte is sent, so a layout failure is a normal error response, not a broken download.
  const pdf = await renderReportPdf({ reportType: query.reportType, meta, rows });
  const filename = reportExportFilename(query.reportType, query.range);

  response.status(200);
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  response.setHeader("Content-Length", String(pdf.length));
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Report-Generated-At", meta.generatedAt);
  response.setHeader("X-Report-Range-Start", meta.range.startAt);
  response.setHeader("X-Report-Range-End", meta.range.endAt);
  response.setHeader("X-Report-Timezone", meta.range.timezone);
  response.setHeader("X-Report-Schema-Version", String(meta.schemaVersion));
  response.setHeader("X-Report-Row-Count", String(meta.rowCount));
  if (meta.dataAvailableFrom) response.setHeader("X-Report-Data-Available-From", meta.dataAvailableFrom);
  response.end(pdf);
});
