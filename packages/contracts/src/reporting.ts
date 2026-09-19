import { z } from "zod";

import { CURRENCY_CODES, DEAL_STATUSES, VISIT_STATUSES } from "./enums/index.js";
import { PLATFORM_POLICY } from "./platform-policy.js";

const DAY_MS = 86_400_000;

export const REPORT_RANGE_KINDS = ["MONTH", "YEAR", "CUSTOM"] as const;
export const SUPER_ADMIN_REPORT_TYPES = [
  "BOOKINGS",
  "VISITS_AND_VIEWS",
  "REVENUE",
  "CLIENTS_AND_OWNERS",
  "BOOKING_DETAILS",
] as const;
export const REPORT_EXPORT_FORMATS = ["PDF"] as const;

export type ReportRangeKind = (typeof REPORT_RANGE_KINDS)[number];
export type SuperAdminReportType = (typeof SUPER_ADMIN_REPORT_TYPES)[number];
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

export const reportRangeKindSchema = z.enum(REPORT_RANGE_KINDS);
export const superAdminReportTypeSchema = z.enum(SUPER_ADMIN_REPORT_TYPES);
export const reportExportFormatSchema = z.enum(REPORT_EXPORT_FORMATS);

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealUtcDate, "Date must be valid.");

export const analyticsRangeSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("MONTH"),
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("YEAR"),
      year: z.number().int().min(1970).max(9999),
    })
    .strict(),
  z
    .object({
      kind: z.literal("CUSTOM"),
      startDate: dateOnlySchema,
      endDate: dateOnlySchema,
    })
    .strict()
    .superRefine((range, context) => {
      const start = parseDateOnlyUtc(range.startDate);
      const end = parseDateOnlyUtc(range.endDate);
      if (start === null || end === null) return;
      if (end < start) {
        context.addIssue({ code: "custom", message: "End date must not be before start date.", path: ["endDate"] });
        return;
      }
      const inclusiveDays = Math.floor((end - start) / DAY_MS) + 1;
      if (inclusiveDays > PLATFORM_POLICY.reporting.maximumCustomRangeDays) {
        context.addIssue({
          code: "custom",
          message: `Custom range must not exceed ${PLATFORM_POLICY.reporting.maximumCustomRangeDays} days.`,
          path: ["endDate"],
        });
      }
    }),
]);

export const superAdminAnalyticsQuerySchema = z
  .object({
    range: analyticsRangeSchema,
    timezone: z.literal(PLATFORM_POLICY.reporting.timezone),
    topLimit: z.number().int().min(1).max(PLATFORM_POLICY.reporting.maximumTopResults).optional(),
  })
  .strict();

export const superAdminReportQuerySchema = z
  .object({
    reportType: superAdminReportTypeSchema,
    range: analyticsRangeSchema,
    timezone: z.literal(PLATFORM_POLICY.reporting.timezone),
    format: reportExportFormatSchema,
  })
  .strict();

export type AnalyticsRangeDto = z.infer<typeof analyticsRangeSchema>;
export type SuperAdminAnalyticsQueryDto = z.infer<typeof superAdminAnalyticsQuerySchema>;
export type SuperAdminReportQueryDto = z.infer<typeof superAdminReportQuerySchema>;

/** Bounds paginated identity/financial drill-down requests to predictable query costs. */
export const superAdminAnalyticsDrilldownQuerySchema = superAdminAnalyticsQuerySchema.extend({
  page: z.number().int().min(1).max(10_000).default(1),
  limit: z.number().int().min(1).max(50).default(25),
});

export type SuperAdminAnalyticsDrilldownQueryDto = z.infer<typeof superAdminAnalyticsDrilldownQuerySchema>;

const currencyAmountSchema = z
  .object({
    currency: z.enum(CURRENCY_CODES),
    amountMinor: z.number().int().min(0),
  })
  .strict();

export type CurrencyAmountDto = z.infer<typeof currencyAmountSchema>;

/** Normalized, UTC-resolved echo of the requested range so a client never has to re-derive boundaries. */
export const normalizedAnalyticsRangeSchema = z
  .object({
    kind: reportRangeKindSchema,
    startAt: z.string().datetime({ offset: true }),
    endAt: z.string().datetime({ offset: true }),
    timezone: z.literal(PLATFORM_POLICY.reporting.timezone),
  })
  .strict();

export type NormalizedAnalyticsRangeDto = z.infer<typeof normalizedAnalyticsRangeSchema>;

export const analyticsTopPropertySchema = z
  .object({
    rank: z.number().int().min(1),
    propertyId: z.string().min(1),
    title: z.string().min(1),
    ownerId: z.string().min(1),
    count: z.number().int().min(0),
  })
  .strict();

export type AnalyticsTopPropertyDto = z.infer<typeof analyticsTopPropertySchema>;

const analyticsRoleGrowthSchema = z
  .object({
    totalAllTime: z.number().int().min(0),
    newInRange: z.number().int().min(0),
  })
  .strict();

export type AnalyticsRoleGrowthDto = z.infer<typeof analyticsRoleGrowthSchema>;

/**
 * Platform-wide analytics summary for one normalized date range.
 * Contains only aggregate counts and currency-grouped sums — no participant identity data,
 * so it is safe behind `requireSuperAdmin` alone (see PCR-17 metric contract).
 */
export const superAdminAnalyticsSummarySchema = z
  .object({
    range: normalizedAnalyticsRangeSchema,
    propertiesListed: z.number().int().min(0),
    propertiesBooked: z.number().int().min(0),
    totalBookings: z.number().int().min(0),
    pendingBookings: z.number().int().min(0),
    successfulBookings: z.number().int().min(0),
    cancelledBookings: z.number().int().min(0),
    /** Deals in the legacy `NOT_STARTED` status — shown separately, never relabelled as cancelled. */
    legacyNotStartedBookings: z.number().int().min(0),
    visitRequests: z.number().int().min(0),
    completedPropertyVisits: z.number().int().min(0),
    recordedPropertyViews: z.number().int().min(0),
    /** Earliest date privacy-minimal view buckets exist for; null when no bucket has been recorded yet. */
    propertyViewsDataAvailableFrom: dateOnlySchema.nullable(),
    /** Rent actually collected through verified payments (the whole agreed rent of each paid Deal). */
    grossRentCollected: z.array(currencyAmountSchema),
    platformCommissionRevenue: z.array(currencyAmountSchema),
    ownerPayableLiability: z.array(currencyAmountSchema),
    clients: analyticsRoleGrowthSchema,
    owners: analyticsRoleGrowthSchema,
    mostViewedProperties: z.array(analyticsTopPropertySchema).max(PLATFORM_POLICY.reporting.maximumTopResults),
    mostBookedProperties: z.array(analyticsTopPropertySchema).max(PLATFORM_POLICY.reporting.maximumTopResults),
  })
  .strict();

export type SuperAdminAnalyticsSummaryDto = z.infer<typeof superAdminAnalyticsSummarySchema>;

const dealStatusEnumForReporting = z.enum(DEAL_STATUSES);

/**
 * One booking row for the paginated identity/financial drill-down.
 * Carries participant display names only — never email, phone, or other private contact fields.
 */
export const analyticsBookingDrilldownRowSchema = z
  .object({
    dealId: z.string().min(1),
    propertyId: z.string().min(1),
    propertyTitle: z.string().min(1),
    ownerDisplayName: z.string().min(1),
    clientDisplayName: z.string().min(1),
    status: dealStatusEnumForReporting,
    currency: z.enum(CURRENCY_CODES),
    agreedRentAmountMinor: z.number().int().min(0),
    commissionAmountMinor: z.number().int().min(0),
    ownerPayoutAmountMinor: z.number().int().min(0),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type AnalyticsBookingDrilldownRowDto = z.infer<typeof analyticsBookingDrilldownRowSchema>;

export const superAdminAnalyticsDrilldownSchema = z
  .object({
    range: normalizedAnalyticsRangeSchema,
    bookings: z.array(analyticsBookingDrilldownRowSchema),
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict();

export type SuperAdminAnalyticsDrilldownDto = z.infer<typeof superAdminAnalyticsDrilldownSchema>;

// ── PCR-18: Super Admin reports and PDF export ──────────────────────────────────────────
//
// Every report type below reuses `analyticsRangeSchema`/`resolveAnalyticsRangeUtc` so on-screen,
// paginated, and exported totals can never diverge from the PCR-17 analytics summary. "Views" stay
// aggregate-only per the privacy-minimal design (see PCR-17's `recordedPropertyViews`/
// `mostViewedProperties`) — VISITS_AND_VIEWS exports identity-bearing VisitRequest rows only;
// there is no additional per-row view event to export without re-identifying an anonymous view.

/** Bounds the on-screen paginated report view — same page/limit shape as the PCR-17 drill-down. */
export const superAdminReportListQuerySchema = superAdminAnalyticsDrilldownQuerySchema.extend({
  reportType: superAdminReportTypeSchema,
});

export type SuperAdminReportListQueryDto = z.infer<typeof superAdminReportListQuerySchema>;

/** Every report — on-screen or exported — carries this metadata so a client never re-derives it. */
export const reportMetaSchema = z
  .object({
    reportType: superAdminReportTypeSchema,
    generatedAt: z.string().datetime({ offset: true }),
    range: normalizedAnalyticsRangeSchema,
    filters: z.record(z.string(), z.unknown()),
    /** Earliest date privacy-minimal view buckets exist for; null outside VISITS_AND_VIEWS or when none recorded yet. */
    dataAvailableFrom: dateOnlySchema.nullable(),
    currencies: z.array(z.enum(CURRENCY_CODES)),
    schemaVersion: z.literal(PLATFORM_POLICY.reports.schemaVersion),
    rowCount: z.number().int().min(0),
  })
  .strict();

export type ReportMetaDto = z.infer<typeof reportMetaSchema>;

function reportListResponseSchema<T extends z.ZodType>(rowSchema: T) {
  return z
    .object({
      meta: reportMetaSchema,
      page: z.number().int().min(1),
      limit: z.number().int().min(1),
      rows: z.array(rowSchema),
    })
    .strict();
}

/** BOOKINGS report row — identical shape to the PCR-17 booking drill-down row. */
export const bookingReportRowSchema = analyticsBookingDrilldownRowSchema;
export type BookingReportRowDto = z.infer<typeof bookingReportRowSchema>;
export const superAdminBookingsReportSchema = reportListResponseSchema(bookingReportRowSchema);
export type SuperAdminBookingsReportDto = z.infer<typeof superAdminBookingsReportSchema>;

const visitStatusEnumForReporting = z.enum(VISIT_STATUSES);

/** VISITS_AND_VIEWS report row — one row per VisitRequest in range; "views" stay aggregate-only. */
export const visitReportRowSchema = z
  .object({
    visitId: z.string().min(1),
    propertyId: z.string().min(1),
    propertyTitle: z.string().min(1),
    ownerDisplayName: z.string().min(1),
    clientDisplayName: z.string().min(1),
    status: visitStatusEnumForReporting,
    requestedAt: z.string().datetime({ offset: true }),
    scheduledFor: z.string().datetime({ offset: true }).nullable(),
    visitedAt: z.string().datetime({ offset: true }).nullable(),
    officialOutcome: z.enum(["DEAL_SUCCESSFUL", "DEAL_FAILED"]).nullable(),
  })
  .strict();
export type VisitReportRowDto = z.infer<typeof visitReportRowSchema>;
export const superAdminVisitsReportSchema = reportListResponseSchema(visitReportRowSchema);
export type SuperAdminVisitsReportDto = z.infer<typeof superAdminVisitsReportSchema>;

/** REVENUE report row — sourced only from the append-only, verified commission ledger. */
export const revenueReportRowSchema = z
  .object({
    dealId: z.string().min(1),
    propertyId: z.string().min(1),
    propertyTitle: z.string().min(1),
    ownerDisplayName: z.string().min(1),
    currency: z.enum(CURRENCY_CODES),
    rentCollectedAmountMinor: z.number().int().min(0),
    commissionAmountMinor: z.number().int().min(0),
    ownerPayoutAmountMinor: z.number().int().min(0),
    confirmedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type RevenueReportRowDto = z.infer<typeof revenueReportRowSchema>;
export const superAdminRevenueReportSchema = reportListResponseSchema(revenueReportRowSchema);
export type SuperAdminRevenueReportDto = z.infer<typeof superAdminRevenueReportSchema>;

/** CLIENTS_AND_OWNERS report row — new Users (by role) whose `createdAt` is in range. */
export const clientOrOwnerReportRowSchema = z
  .object({
    userId: z.string().min(1),
    displayName: z.string().min(1),
    email: z.string().email(),
    role: z.enum(["CLIENT", "HOUSE_OWNER"]),
    status: z.string().min(1),
    verificationStatus: z.string().nullable(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type ClientOrOwnerReportRowDto = z.infer<typeof clientOrOwnerReportRowSchema>;
export const superAdminClientsAndOwnersReportSchema = reportListResponseSchema(clientOrOwnerReportRowSchema);
export type SuperAdminClientsAndOwnersReportDto = z.infer<typeof superAdminClientsAndOwnersReportSchema>;

/** BOOKING_DETAILS report row — the booking row extended with property/agent/lifecycle detail. */
export const bookingDetailReportRowSchema = analyticsBookingDrilldownRowSchema.extend({
  propertyAddress: z.string().min(1),
  agentDisplayName: z.string().nullable(),
  visitedAt: z.string().datetime({ offset: true }).nullable(),
  contactReleasedAt: z.string().datetime({ offset: true }).nullable(),
  completedAt: z.string().datetime({ offset: true }).nullable(),
  cancelledAt: z.string().datetime({ offset: true }).nullable(),
  cancellationReason: z.string().nullable(),
});
export type BookingDetailReportRowDto = z.infer<typeof bookingDetailReportRowSchema>;
export const superAdminBookingDetailsReportSchema = reportListResponseSchema(bookingDetailReportRowSchema);
export type SuperAdminBookingDetailsReportDto = z.infer<typeof superAdminBookingDetailsReportSchema>;

function parseDateOnlyUtc(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
    ? timestamp
    : null;
}

function isRealUtcDate(value: string): boolean {
  return parseDateOnlyUtc(value) !== null;
}
