import type { SuperAdminReportType } from "@rental/contracts";

import { useSuperAdminReportsController } from "../../controllers/reports/use-super-admin-reports-controller";
import { formatRentAmount } from "../../shared/rent-formatter";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";
import { RangeFilterFields } from "../components/shared/RangeFilterFields";

const REPORT_TYPE_LABELS: Record<SuperAdminReportType, string> = {
  BOOKINGS: "Bookings",
  VISITS_AND_VIEWS: "Visits",
  REVENUE: "Revenue",
  CLIENTS_AND_OWNERS: "Clients and Owners",
  BOOKING_DETAILS: "Booking details",
};

interface ReportColumn {
  label: string;
  render: (row: Record<string, unknown>) => string;
}

const money = (value: unknown) => formatRentAmount(Number(value));
const dateTime = (value: unknown) => (value ? new Date(String(value)).toLocaleString() : "—");
const text = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : String(value));

const REPORT_COLUMNS: Record<SuperAdminReportType, ReportColumn[]> = {
  BOOKINGS: [
    { label: "Property", render: (row) => text(row.propertyTitle) },
    { label: "Owner", render: (row) => text(row.ownerDisplayName) },
    { label: "Client", render: (row) => text(row.clientDisplayName) },
    { label: "Status", render: (row) => text(row.status) },
    { label: "Agreed rent", render: (row) => money(row.agreedRentAmountMinor) },
    { label: "Commission", render: (row) => money(row.commissionAmountMinor) },
    { label: "Owner payout", render: (row) => money(row.ownerPayoutAmountMinor) },
    { label: "Created at", render: (row) => dateTime(row.createdAt) },
  ],
  VISITS_AND_VIEWS: [
    { label: "Property", render: (row) => text(row.propertyTitle) },
    { label: "Owner", render: (row) => text(row.ownerDisplayName) },
    { label: "Client", render: (row) => text(row.clientDisplayName) },
    { label: "Status", render: (row) => text(row.status) },
    { label: "Requested at", render: (row) => dateTime(row.requestedAt) },
    { label: "Visited at", render: (row) => dateTime(row.visitedAt) },
    { label: "Official outcome", render: (row) => text(row.officialOutcome) },
  ],
  REVENUE: [
    { label: "Property", render: (row) => text(row.propertyTitle) },
    { label: "Owner", render: (row) => text(row.ownerDisplayName) },
    { label: "Rent collected", render: (row) => money(row.rentCollectedAmountMinor) },
    { label: "Commission", render: (row) => money(row.commissionAmountMinor) },
    { label: "Owner payout", render: (row) => money(row.ownerPayoutAmountMinor) },
    { label: "Confirmed at", render: (row) => dateTime(row.confirmedAt) },
  ],
  CLIENTS_AND_OWNERS: [
    { label: "Name", render: (row) => text(row.displayName) },
    { label: "Email", render: (row) => text(row.email) },
    { label: "Role", render: (row) => text(row.role) },
    { label: "Status", render: (row) => text(row.status) },
    { label: "Verification", render: (row) => text(row.verificationStatus) },
    { label: "Created at", render: (row) => dateTime(row.createdAt) },
  ],
  BOOKING_DETAILS: [
    { label: "Property", render: (row) => text(row.propertyTitle) },
    { label: "Address", render: (row) => text(row.propertyAddress) },
    { label: "Owner", render: (row) => text(row.ownerDisplayName) },
    { label: "Client", render: (row) => text(row.clientDisplayName) },
    { label: "Agent", render: (row) => text(row.agentDisplayName) },
    { label: "Status", render: (row) => text(row.status) },
    { label: "Visited at", render: (row) => dateTime(row.visitedAt) },
    { label: "Contact released at", render: (row) => dateTime(row.contactReleasedAt) },
    { label: "Completed at", render: (row) => dateTime(row.completedAt) },
    { label: "Cancelled at", render: (row) => dateTime(row.cancelledAt) },
  ],
};

/** Super Admin filterable reports with an on-screen paginated view and a bounded, PDF export. */
export function SuperAdminReportsPage() {
  const controller = useSuperAdminReportsController();
  const data = controller.list.data;
  const columns = REPORT_COLUMNS[controller.reportType];

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Super Admin only</p>
        <h1 className="mt-3 font-serif text-5xl">Reports</h1>
        <p className="mt-3 max-w-3xl text-[var(--color-text-subtle)]">
          Filterable booking, visit, revenue, and Client/Owner reports using the same definitions and range parser as
          Platform analytics, so on-screen totals and the PDF export can never diverge.
        </p>

        <form
          className="mt-8 grid gap-4 border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:grid-cols-3"
          onSubmit={(event) => event.preventDefault()}
          aria-label="Report filter"
        >
          <label className="text-sm md:col-span-3">
            Report type
            <select
              value={controller.reportType}
              onChange={(event) => controller.setReportType(event.target.value as SuperAdminReportType)}
              className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
            >
              {Object.entries(REPORT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <RangeFilterFields
            rangeKind={controller.rangeKind}
            setRangeKind={controller.setRangeKind}
            month={controller.month}
            setMonth={controller.setMonth}
            year={controller.year}
            setYear={controller.setYear}
            startDate={controller.startDate}
            setStartDate={controller.setStartDate}
            endDate={controller.endDate}
            setEndDate={controller.setEndDate}
          />
        </form>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={controller.pdfExport.isPending}
            onClick={controller.exportPdf}
            className="bg-[var(--color-primary)] px-5 py-3 text-sm text-white disabled:opacity-50"
          >
            {controller.pdfExport.isPending ? "Preparing PDF…" : "Download PDF"}
          </button>
          {controller.pdfExport.isSuccess ? (
            <span role="status" className="text-sm text-[var(--color-success)]">
              Download started.
            </span>
          ) : null}
        </div>

        {controller.pdfExport.isError ? (
          <div className="mt-4">
            <AsyncError
              title="Export unavailable"
              message={controller.pdfExportErrorMessage ?? "The report export could not be completed."}
            />
          </div>
        ) : null}

        {controller.list.isPending ? <LoadingIndicator label="Loading report…" /> : null}

        {controller.list.isError ? (
          <div className="mt-6">
            <AsyncError
              title="Report unavailable"
              message={controller.listErrorMessage ?? "The report could not be loaded."}
              onRetry={() => void controller.list.refetch()}
            />
          </div>
        ) : null}

        {data ? (
          <div className="mt-6">
            <p className="text-sm text-[var(--color-text-subtle)]" aria-live="polite">
              Generated {new Date(data.meta.generatedAt).toLocaleString()} · {data.meta.rowCount} total row
              {data.meta.rowCount === 1 ? "" : "s"} · schema v{data.meta.schemaVersion}
              {data.meta.dataAvailableFrom ? ` · data available from ${data.meta.dataAvailableFrom}` : ""}
              {controller.list.isFetching ? " · Refreshing…" : ""}
            </p>

            <div className="mt-4 overflow-x-auto border border-[var(--color-border)]">
              <table className="w-full min-w-[720px] text-left text-sm">
                <caption className="sr-only">{REPORT_TYPE_LABELS[controller.reportType]} report rows</caption>
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                    {columns.map((column) => (
                      <th key={column.label} scope="col" className="p-3 font-medium">
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 ? (
                    <tr>
                      <td className="p-3 text-[var(--color-text-subtle)]" colSpan={columns.length}>
                        No rows for this range.
                      </td>
                    </tr>
                  ) : (
                    data.rows.map((row, index) => (
                      <tr key={index} className="border-b border-[var(--color-border)] last:border-0">
                        {columns.map((column) => (
                          <td key={column.label} className="p-3">
                            {column.render(row as unknown as Record<string, unknown>)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex items-center gap-3 text-sm">
              <button
                type="button"
                disabled={controller.page <= 1}
                onClick={controller.previousPage}
                className="border border-[var(--color-border)] px-3 py-1.5 disabled:opacity-50"
              >
                Previous
              </button>
              <span>Page {controller.page}</span>
              <button
                type="button"
                disabled={controller.page * data.limit >= data.meta.rowCount}
                onClick={controller.nextPage}
                className="border border-[var(--color-border)] px-3 py-1.5 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
