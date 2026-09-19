import type {
  AnalyticsRangeDto,
  ErrorEnvelopeDto,
  SuperAdminBookingDetailsReportDto,
  SuperAdminBookingsReportDto,
  SuperAdminClientsAndOwnersReportDto,
  SuperAdminReportType,
  SuperAdminRevenueReportDto,
  SuperAdminVisitsReportDto,
} from "@rental/contracts";
import { PLATFORM_POLICY } from "@rental/contracts";

import { parseFrontendEnv } from "../../config/frontend-env";
import { accessTokenStore } from "../auth/access-token.store";
import { rangeQueryParams } from "./analytics-range.util";
import { apiRequest, ApiRequestError } from "./api-client";

const { apiBaseUrl } = parseFrontendEnv(import.meta.env);

export type SuperAdminReportListResult =
  | SuperAdminBookingsReportDto
  | SuperAdminVisitsReportDto
  | SuperAdminRevenueReportDto
  | SuperAdminClientsAndOwnersReportDto
  | SuperAdminBookingDetailsReportDto;

/** On-screen, paginated Super Admin report view. Super Admin only, like the export. */
export function getSuperAdminReportList(
  reportType: SuperAdminReportType,
  range: AnalyticsRangeDto,
  page: number,
  limit: number,
  signal: AbortSignal | null = null,
) {
  const parameters = new URLSearchParams({
    reportType,
    ...rangeQueryParams(range),
    timezone: PLATFORM_POLICY.reporting.timezone,
    page: String(page),
    limit: String(limit),
  });
  return apiRequest<SuperAdminReportListResult>(`/super-admin/reports?${parameters.toString()}`, { signal });
}

export interface ReportPdfDownload {
  blob: Blob;
  filename: string;
}

/**
 * Downloads the bounded PDF export. Bearer auth is not cookie-based here, so a plain `<a href>`
 * cannot carry the Authorization header — this fetches the file directly and hands back a Blob
 * for the caller to save via `URL.createObjectURL`.
 */
export async function downloadSuperAdminReportPdf(
  reportType: SuperAdminReportType,
  range: AnalyticsRangeDto,
  signal: AbortSignal | null = null,
): Promise<ReportPdfDownload> {
  const parameters = new URLSearchParams({
    reportType,
    ...rangeQueryParams(range),
    timezone: PLATFORM_POLICY.reporting.timezone,
    format: "PDF",
  });
  const token = accessTokenStore.get();
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);

  const response = await fetch(`${apiBaseUrl}/super-admin/reports/export?${parameters.toString()}`, {
    headers,
    credentials: "include",
    ...(signal ? { signal } : {}),
  });

  if (!response.ok) {
    throw await reportRequestError(response);
  }

  const blob = await response.blob();
  const filename = filenameFromContentDisposition(response.headers.get("content-disposition")) ?? "report.pdf";
  return { blob, filename };
}

async function reportRequestError(response: Response): Promise<ApiRequestError> {
  const body: unknown = await response.json().catch(() => null);
  const envelope: ErrorEnvelopeDto =
    body && typeof body === "object" && "error" in body
      ? (body as ErrorEnvelopeDto)
      : {
          error: {
            code: "REQUEST_FAILED",
            message: "The report export could not be completed.",
            details: [],
            requestId: "client",
          },
        };
  return new ApiRequestError(envelope, response.status);
}

function filenameFromContentDisposition(value: string | null): string | null {
  if (!value) return null;
  const match = /filename="([^"]+)"/.exec(value);
  return match?.[1] ?? null;
}
