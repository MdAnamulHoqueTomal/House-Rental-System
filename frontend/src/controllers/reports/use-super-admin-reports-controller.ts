import type { AnalyticsRangeDto, SuperAdminReportType } from "@rental/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { downloadSuperAdminReportPdf, getSuperAdminReportList } from "../../models/api/report.api";
import { queryKeys } from "../../models/query-keys";

export type AnalyticsRangeKind = AnalyticsRangeDto["kind"];

const REPORT_PAGE_SIZE = 25;

interface ApiErrorEnvelope {
  error?: { code?: string };
}

/** Maps a shared analytics/reporting error code to user-facing copy. */
export function getReportErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;
  switch (code) {
    case "ANALYTICS_RANGE_IN_FUTURE":
      return "That reporting range has not started yet.";
    case "REPORT_EXPORT_ROW_LIMIT_EXCEEDED":
      return "This report exceeds the 10,000-row synchronous export limit. Narrow the range and try again.";
    case "VALIDATION_FAILED":
      return "That report request is invalid. Check the range and try again.";
    default:
      return "The report could not be completed.";
  }
}

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayValue(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Drives the Super Admin reports page: report-type/range filters, the on-screen list, and PDF export. */
export function useSuperAdminReportsController() {
  const [reportType, setReportType] = useState<SuperAdminReportType>("BOOKINGS");
  const [rangeKind, setRangeKindState] = useState<AnalyticsRangeKind>("MONTH");
  const [month, setMonth] = useState(currentMonthValue());
  const [year, setYear] = useState(new Date().getFullYear());
  const [startDate, setStartDate] = useState(todayValue());
  const [endDate, setEndDate] = useState(todayValue());
  const [page, setPage] = useState(1);

  const range: AnalyticsRangeDto = useMemo(() => {
    if (rangeKind === "MONTH") return { kind: "MONTH", month };
    if (rangeKind === "YEAR") return { kind: "YEAR", year };
    return { kind: "CUSTOM", startDate, endDate };
  }, [rangeKind, month, year, startDate, endDate]);

  const list = useQuery({
    queryKey: queryKeys.reports.list(reportType, range, page, REPORT_PAGE_SIZE),
    queryFn: ({ signal }) => getSuperAdminReportList(reportType, range, page, REPORT_PAGE_SIZE, signal),
  });

  const pdfExport = useMutation({
    mutationFn: () => downloadSuperAdminReportPdf(reportType, range),
    onSuccess: ({ blob, filename }) => triggerBrowserDownload(blob, filename),
  });

  function changeReportType(nextType: SuperAdminReportType) {
    setReportType(nextType);
    setPage(1);
    pdfExport.reset();
  }

  function changeRangeKind(nextKind: AnalyticsRangeKind) {
    setRangeKindState(nextKind);
    setPage(1);
  }

  return {
    reportType,
    setReportType: changeReportType,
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
    list,
    listErrorMessage: list.error ? getReportErrorMessage(list.error) : null,
    page,
    nextPage: () => setPage((current) => current + 1),
    previousPage: () => setPage((current) => Math.max(1, current - 1)),
    pdfExport,
    pdfExportErrorMessage: pdfExport.error ? getReportErrorMessage(pdfExport.error) : null,
    exportPdf: () => pdfExport.mutate(),
  };
}
