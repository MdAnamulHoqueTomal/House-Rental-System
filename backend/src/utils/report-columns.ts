import type {
  BookingDetailReportRowDto,
  BookingReportRowDto,
  ClientOrOwnerReportRowDto,
  RevenueReportRowDto,
  SuperAdminReportType,
  VisitReportRowDto,
} from "@rental/contracts";

/** Reports are written for people in Bangladesh, so every timestamp is shown in Dhaka time. */
export const REPORT_TIME_ZONE = "Asia/Dhaka";

const EMPTY = "—";

const dateTimeFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** `2026-09-19 14:30` in Dhaka time, or an em dash when the value is absent. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return EMPTY;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return EMPTY;
  const parts = Object.fromEntries(dateTimeFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** `BDT 25,000.00` from a minor-unit integer. */
export function formatMoney(amountMinor: number, currency: string): string {
  const negative = amountMinor < 0;
  const absolute = Math.abs(amountMinor);
  const whole = Math.floor(absolute / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (absolute % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${currency} ${whole}.${fraction}`;
}

function text(value: string | null | undefined): string {
  return value === null || value === undefined || value === "" ? EMPTY : value;
}

/** `AWAITING_PAYMENT` → `Awaiting payment`. */
export function humanize(value: string | null | undefined): string {
  if (!value) return EMPTY;
  const spaced = value.replaceAll("_", " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export interface ReportColumn<TRow> {
  header: string;
  /** Relative width; columns share the page width in proportion to their weights. */
  weight: number;
  align?: "left" | "right";
  value: (row: TRow) => string;
}

const bookingColumns: ReportColumn<BookingReportRowDto>[] = [
  { header: "Deal ID", weight: 2.2, value: (row) => row.dealId },
  { header: "Property", weight: 2.2, value: (row) => text(row.propertyTitle) },
  { header: "Owner", weight: 1.4, value: (row) => text(row.ownerDisplayName) },
  { header: "Client", weight: 1.2, value: (row) => text(row.clientDisplayName) },
  { header: "Status", weight: 1.5, value: (row) => humanize(row.status) },
  {
    header: "Agreed rent",
    weight: 1.6,
    align: "right",
    value: (row) => formatMoney(row.agreedRentAmountMinor, row.currency),
  },
  {
    header: "Commission",
    weight: 1.5,
    align: "right",
    value: (row) => formatMoney(row.commissionAmountMinor, row.currency),
  },
  {
    header: "Owner payout",
    weight: 1.6,
    align: "right",
    value: (row) => formatMoney(row.ownerPayoutAmountMinor, row.currency),
  },
  { header: "Created", weight: 1.7, value: (row) => formatDateTime(row.createdAt) },
];

const visitColumns: ReportColumn<VisitReportRowDto>[] = [
  { header: "Visit ID", weight: 2.2, value: (row) => row.visitId },
  { header: "Property", weight: 2.2, value: (row) => text(row.propertyTitle) },
  { header: "Owner", weight: 1.4, value: (row) => text(row.ownerDisplayName) },
  { header: "Client", weight: 1.4, value: (row) => text(row.clientDisplayName) },
  { header: "Status", weight: 1.5, value: (row) => humanize(row.status) },
  { header: "Requested", weight: 1.6, value: (row) => formatDateTime(row.requestedAt) },
  { header: "Scheduled for", weight: 1.6, value: (row) => formatDateTime(row.scheduledFor) },
  { header: "Visited", weight: 1.6, value: (row) => formatDateTime(row.visitedAt) },
  { header: "Official outcome", weight: 1.4, value: (row) => humanize(row.officialOutcome) },
];

const revenueColumns: ReportColumn<RevenueReportRowDto>[] = [
  { header: "Deal ID", weight: 2.2, value: (row) => row.dealId },
  { header: "Property", weight: 2.4, value: (row) => text(row.propertyTitle) },
  { header: "Owner", weight: 1.8, value: (row) => text(row.ownerDisplayName) },
  {
    header: "Rent collected",
    weight: 1.7,
    align: "right",
    value: (row) => formatMoney(row.rentCollectedAmountMinor, row.currency),
  },
  {
    header: "Commission",
    weight: 1.6,
    align: "right",
    value: (row) => formatMoney(row.commissionAmountMinor, row.currency),
  },
  {
    header: "Owner payout",
    weight: 1.7,
    align: "right",
    value: (row) => formatMoney(row.ownerPayoutAmountMinor, row.currency),
  },
  { header: "Confirmed", weight: 1.7, value: (row) => formatDateTime(row.confirmedAt) },
];

const clientOrOwnerColumns: ReportColumn<ClientOrOwnerReportRowDto>[] = [
  { header: "User ID", weight: 2.2, value: (row) => row.userId },
  { header: "Name", weight: 2, value: (row) => text(row.displayName) },
  { header: "Email", weight: 2.6, value: (row) => text(row.email) },
  { header: "Role", weight: 1.2, value: (row) => humanize(row.role) },
  { header: "Status", weight: 1.1, value: (row) => humanize(row.status) },
  { header: "Verification", weight: 1.3, value: (row) => humanize(row.verificationStatus) },
  { header: "Joined", weight: 1.7, value: (row) => formatDateTime(row.createdAt) },
];

/** One labelled value of a booking-detail record. `span` is how many of the four grid columns it may use. */
export interface DetailField {
  label: string;
  value: string;
  span?: 1 | 2 | 4;
}

/** Booking details are too wide for a table, so each Deal is printed as a labelled record. */
export function bookingDetailRecord(row: BookingDetailReportRowDto): { title: string; fields: DetailField[] } {
  return {
    title: text(row.propertyTitle),
    fields: [
      { label: "Deal ID", value: row.dealId, span: 2 },
      { label: "Status", value: humanize(row.status) },
      { label: "Created", value: formatDateTime(row.createdAt) },
      { label: "Property address", value: text(row.propertyAddress), span: 4 },
      { label: "Owner", value: text(row.ownerDisplayName) },
      { label: "Client", value: text(row.clientDisplayName) },
      { label: "Agent", value: text(row.agentDisplayName) },
      { label: "Visited", value: formatDateTime(row.visitedAt) },
      { label: "Agreed rent", value: formatMoney(row.agreedRentAmountMinor, row.currency) },
      { label: "Commission", value: formatMoney(row.commissionAmountMinor, row.currency) },
      { label: "Owner payout", value: formatMoney(row.ownerPayoutAmountMinor, row.currency) },
      { label: "Contact released", value: formatDateTime(row.contactReleasedAt) },
      { label: "Completed", value: formatDateTime(row.completedAt) },
      { label: "Cancelled", value: formatDateTime(row.cancelledAt) },
      { label: "Cancellation reason", value: text(row.cancellationReason), span: 2 },
    ],
  };
}

export type ReportLayout =
  { kind: "table"; title: string; columns: ReportColumn<never>[] } | { kind: "records"; title: string };

/** How each Super Admin report type is titled and laid out in the PDF. */
export function reportLayoutFor(reportType: SuperAdminReportType): ReportLayout {
  switch (reportType) {
    case "BOOKINGS":
      return { kind: "table", title: "Bookings report", columns: bookingColumns as ReportColumn<never>[] };
    case "VISITS_AND_VIEWS":
      return { kind: "table", title: "Visits and views report", columns: visitColumns as ReportColumn<never>[] };
    case "REVENUE":
      return { kind: "table", title: "Revenue report", columns: revenueColumns as ReportColumn<never>[] };
    case "CLIENTS_AND_OWNERS":
      return {
        kind: "table",
        title: "Clients and Owners report",
        columns: clientOrOwnerColumns as ReportColumn<never>[],
      };
    case "BOOKING_DETAILS":
      return { kind: "records", title: "Booking details report" };
  }
}
