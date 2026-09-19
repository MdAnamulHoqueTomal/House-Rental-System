import { describe, expect, it } from "vitest";

import {
  ADMIN_PERMISSIONS,
  API_VERSION,
  APP_NAME,
  DEAL_STATUSES,
  PLATFORM_POLICY,
  PROPERTY_ALREADY_BOOKED_ERROR,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  USER_ROLES,
  VERIFICATION_STATUSES,
  VISIT_STATUSES,
  createAgentProfileSchema,
  analyticsRangeSchema,
  clientBookingIntentSchema,
  errorEnvelopeSchema,
  dashboardOverviewSchema,
  geocodeQuerySchema,
  paymentInitiationSchema,
  propertyDraftSchema,
  propertyViewingSlotsDraftSchema,
  publicDealSchema,
  publicNotificationSchema,
  publicPropertySchema,
  normalizeUserPhoneNumber,
  publicUserSchema,
  userPhoneNumberSchema,
  publicVisitRequestSchema,
  successEnvelopeSchema,
  bookingDetailReportRowSchema,
  bookingReportRowSchema,
  clientOrOwnerReportRowSchema,
  reportMetaSchema,
  revenueReportRowSchema,
  superAdminAnalyticsDrilldownQuerySchema,
  superAdminAnalyticsDrilldownSchema,
  superAdminAnalyticsQuerySchema,
  superAdminAnalyticsSummarySchema,
  superAdminBookingDetailsReportSchema,
  superAdminBookingsReportSchema,
  superAdminClientsAndOwnersReportSchema,
  superAdminReportListQuerySchema,
  superAdminReportQuerySchema,
  superAdminRevenueReportSchema,
  superAdminVisitsReportSchema,
  visitReportRowSchema,
  visitAvailabilityUpdateSchema,
  visitTimeProposalResponseSchema,
  viewingSlotSelectionSchema,
} from "./index";

const isoTimestamp = "2026-07-31T00:00:00.000Z";

describe("shared public contract", () => {
  it("exports the approved operational role, permission, and state catalogs", () => {
    expect(APP_NAME).toBe("Rental Platform");
    expect(API_VERSION).toBe("v1");
    expect(USER_ROLES).toEqual(["SUPER_ADMIN", "ADMIN", "HOUSE_OWNER", "CLIENT"]);
    expect(ADMIN_PERMISSIONS).toEqual([
      "USER_VERIFICATION",
      "LISTING_MANAGEMENT",
      "VISIT_COORDINATION",
      "AGENT_MANAGEMENT",
      "AGENT_ASSIGNMENT",
      "DEAL_FINALIZATION",
      "FRAUD_MODERATION",
      "SUPPORT_DISPUTES",
      "REPORTS_READONLY",
    ]);
    expect(VERIFICATION_STATUSES).toEqual(["PENDING", "APPROVED", "REJECTED"]);
    expect(PROPERTY_STATUSES).toEqual(["DRAFT", "PENDING_REVIEW", "ACTIVE", "DEAL_CONFIRMED", "FLAGGED", "ARCHIVED"]);
    expect(VISIT_STATUSES).toEqual([
      "PENDING",
      "DATE_CONFIRMED",
      "AGENT_ASSIGNED",
      "VISITED",
      "DEAL_SUCCESSFUL",
      "DEAL_FAILED",
      "WITHDRAWN",
    ]);
    expect(DEAL_STATUSES).toEqual([
      "NOT_STARTED",
      "AWAITING_PAYMENT",
      "PAYMENT_CONFIRMED",
      "CONTACT_RELEASED",
      "COMPLETED",
      "CANCELLED",
    ]);
    expect(PROPERTY_TYPES).toEqual(["APARTMENT", "HOUSE", "CONDO", "TOWNHOUSE", "STUDIO", "ROOM"]);
  });

  it("normalizes Agent input, accepts local Bangladesh numbers, and rejects non-international ones", () => {
    expect(
      createAgentProfileSchema.parse({
        displayName: " Field Agent ",
        email: "AGENT@EXAMPLE.COM",
        phone: "+8801712345678",
        whatsappPhone: "+8801712345678",
        reason: "Create field profile",
      }),
    ).toMatchObject({ displayName: "Field Agent", email: "agent@example.com" });

    expect(
      createAgentProfileSchema.safeParse({
        displayName: "Field Agent",
        email: "agent@example.com",
        phone: "12345678",
        whatsappPhone: "+8801712345678",
        reason: "Create field profile",
      }).success,
    ).toBe(false);

    expect(
      createAgentProfileSchema.parse({
        displayName: "Field Agent",
        email: "agent@example.com",
        phone: "01712-345678",
        whatsappPhone: "8801812345678",
        reason: "Create field profile",
      }),
    ).toMatchObject({ phone: "+8801712345678", whatsappPhone: "+8801812345678" });
  });

  it("validates success and error envelopes", () => {
    const dataSchema = successEnvelopeSchema(publicUserSchema);

    expect(
      dataSchema.parse({
        data: publicUser(),
        meta: {
          requestId: "request-1",
          pagination: { limit: 20, nextCursor: null },
        },
      }),
    ).toMatchObject({ data: { id: "user_1", role: "CLIENT" } });

    expect(
      errorEnvelopeSchema.parse({
        error: {
          code: "VALIDATION_FAILED",
          message: "Request validation failed.",
          details: [{ field: "email", message: "Invalid email." }],
          requestId: "request-1",
        },
      }),
    ).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
  });

  it("normalizes the phone number forms people type to E.164 and rejects the rest", () => {
    for (const input of ["01712345678", "+8801712345678", "8801712345678", " 01712-345 678 ", "(+880) 1712 345678"]) {
      expect(userPhoneNumberSchema.parse(input)).toBe("+8801712345678");
    }
    expect(userPhoneNumberSchema.parse("+14155552671")).toBe("+14155552671");
    expect(normalizeUserPhoneNumber("01712345678")).toBe("+8801712345678");
    for (const input of ["", "12345", "1712345678", "0171234567", "+0123456789", "phone", "+88017123456789012"]) {
      expect(userPhoneNumberSchema.safeParse(input).success, input).toBe(false);
    }
  });

  it("rejects persistence-native Date objects at the API boundary", () => {
    expect(publicUserSchema.safeParse({ ...publicUser(), createdAt: new Date(isoTimestamp) }).success).toBe(false);
  });

  it("validates safe public DTOs for the approved core domains", () => {
    expect(publicUserSchema.safeParse(publicUser()).success).toBe(true);
    expect(publicPropertySchema.safeParse(publicProperty()).success).toBe(true);
    expect(publicVisitRequestSchema.safeParse(publicVisit()).success).toBe(true);
    expect(publicDealSchema.safeParse(publicDeal()).success).toBe(true);
    expect(publicNotificationSchema.safeParse(publicNotification()).success).toBe(true);
    expect(
      dashboardOverviewSchema.safeParse({
        role: "CLIENT",
        metrics: [{ key: "UNREAD_NOTIFICATIONS", value: 1 }],
        recentNotifications: [publicNotification()],
      }).success,
    ).toBe(true);
    expect(
      dashboardOverviewSchema.safeParse({
        role: "CLIENT",
        metrics: [{ key: "UNREAD_NOTIFICATIONS", value: -1 }],
        recentNotifications: [],
      }).success,
    ).toBe(false);
  });

  it("shares exact property-draft validation messages with every application boundary", () => {
    const result = propertyDraftSchema.safeParse({
      title: "AA",
      description: "A sufficiently detailed property description.",
      rentAmountMinor: 2_200,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4125, 23.8103] },
      type: "APARTMENT",
      bedrooms: 2,
      bathrooms: 1,
    });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Property title must be at least 5 characters.");
  });

  it("bounds and normalizes assisted-address queries", () => {
    expect(geocodeQuerySchema.parse({ address: "  Dhanmondi, Dhaka  " })).toEqual({ address: "Dhanmondi, Dhaka" });
    expect(geocodeQuerySchema.safeParse({ address: "ab" }).success).toBe(false);
    expect(geocodeQuerySchema.safeParse({ address: "Dhaka", unexpected: true }).success).toBe(false);
  });

  it("validates strict visit availability commands with two to five ordered windows", () => {
    const input = {
      timezone: "Asia/Dhaka",
      expectedRevision: 0,
      windows: [
        { startAt: "2030-09-05T10:00:00.000Z", endAt: "2030-09-05T11:00:00.000Z" },
        { startAt: "2030-09-06T10:00:00.000Z", endAt: "2030-09-06T11:00:00.000Z" },
      ],
    };

    expect(visitAvailabilityUpdateSchema.safeParse(input).success).toBe(true);
    expect(visitAvailabilityUpdateSchema.safeParse({ ...input, unexpected: true }).success).toBe(false);
    expect(visitAvailabilityUpdateSchema.safeParse({ ...input, windows: input.windows.slice(0, 1) }).success).toBe(
      false,
    );
    expect(
      visitAvailabilityUpdateSchema.safeParse({
        ...input,
        windows: [{ startAt: "2030-09-05T11:00:00.000Z", endAt: "2030-09-05T10:00:00.000Z" }, input.windows[1]],
      }).success,
    ).toBe(false);
  });

  it("freezes bounded viewing-slot policy and rejects overlaps or invalid capacities", () => {
    expect(PLATFORM_POLICY.viewingSlots).toMatchObject({
      maximumPerListing: 20,
      maximumCapacity: 10,
      minimumDurationMinutes: 30,
      maximumDurationMinutes: 120,
      minimumLeadHours: 24,
      schedulingHorizonDays: 90,
    });

    const validSlots = [
      {
        startAt: "2030-09-05T04:00:00.000Z",
        endAt: "2030-09-05T05:00:00.000Z",
        timezone: "Asia/Dhaka",
        capacity: 3,
      },
      {
        startAt: "2030-09-05T09:00:00.000Z",
        endAt: "2030-09-05T10:00:00.000Z",
        timezone: "Asia/Dhaka",
        capacity: 3,
      },
    ];

    expect(propertyViewingSlotsDraftSchema.safeParse(validSlots).success).toBe(true);
    expect(
      propertyViewingSlotsDraftSchema.safeParse([
        validSlots[0],
        { ...validSlots[1], startAt: "2030-09-05T04:30:00.000Z" },
      ]).success,
    ).toBe(false);
    expect(propertyViewingSlotsDraftSchema.safeParse([{ ...validSlots[0], capacity: 11 }]).success).toBe(false);
    expect(
      viewingSlotSelectionSchema.safeParse({
        slotId: "slot_1",
        expectedSlotRevision: 0,
      }).success,
    ).toBe(true);
    expect(
      viewingSlotSelectionSchema.safeParse({
        slotId: "slot_1",
        expectedSlotRevision: 0,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("freezes explicit alternate-time response shapes without an auto-confirm action", () => {
    expect(
      visitTimeProposalResponseSchema.safeParse({
        action: "ACCEPT",
        expectedProposalRevision: 1,
        expectedVisitRevision: 2,
      }).success,
    ).toBe(true);
    expect(
      visitTimeProposalResponseSchema.safeParse({
        action: "REJECT",
        reason: "Not available at the proposed time.",
        expectedProposalRevision: 1,
        expectedVisitRevision: 2,
      }).success,
    ).toBe(true);
    expect(
      visitTimeProposalResponseSchema.safeParse({
        action: "CONFIRM",
        expectedProposalRevision: 1,
        expectedVisitRevision: 2,
      }).success,
    ).toBe(false);
  });

  it("freezes booking/payment commands and the stable contention response", () => {
    expect(clientBookingIntentSchema.safeParse({ expectedVisitRevision: 4 }).success).toBe(true);
    expect(
      paymentInitiationSchema.safeParse({
        expectedDealRevision: 1,
        idempotencyKey: "payment-attempt-0001",
      }).success,
    ).toBe(true);
    expect(PLATFORM_POLICY.payments).toMatchObject({
      provider: "SSLCOMMERZ",
      currency: "BDT",
      contactReleaseBoundary: "VERIFIED_IPN",
      revenueRecognition: "CONFIRMED_LEDGER",
    });
    expect(PROPERTY_ALREADY_BOOKED_ERROR).toEqual({
      status: 409,
      code: "PROPERTY_ALREADY_BOOKED",
      message: "Sorry, this property is no longer available. Another client has already booked it.",
    });
  });

  it("freezes bounded analytics ranges and PDF-only initial reports", () => {
    expect(
      analyticsRangeSchema.safeParse({ kind: "CUSTOM", startDate: "2025-01-01", endDate: "2026-01-01" }).success,
    ).toBe(true);
    expect(
      analyticsRangeSchema.safeParse({ kind: "CUSTOM", startDate: "2025-01-01", endDate: "2026-01-02" }).success,
    ).toBe(false);
    expect(
      analyticsRangeSchema.safeParse({ kind: "CUSTOM", startDate: "2026-02-30", endDate: "2026-03-01" }).success,
    ).toBe(false);
    expect(
      superAdminAnalyticsQuerySchema.safeParse({
        range: { kind: "MONTH", month: "2026-09" },
        timezone: "Asia/Dhaka",
        topLimit: 10,
      }).success,
    ).toBe(true);
    expect(
      superAdminReportQuerySchema.safeParse({
        reportType: "REVENUE",
        range: { kind: "YEAR", year: 2026 },
        timezone: "Asia/Dhaka",
        format: "CSV",
      }).success,
    ).toBe(false);
    expect(PLATFORM_POLICY.reports).toEqual({
      initialFormat: "PDF",
      maximumExportRows: 10_000,
      nativePdfEnabled: true,
      schemaVersion: 1,
    });
  });

  it("shapes the Super Admin analytics summary and bookings drill-down responses", () => {
    const range = {
      kind: "MONTH" as const,
      startAt: isoTimestamp,
      endAt: isoTimestamp,
      timezone: "Asia/Dhaka" as const,
    };
    const validSummary = {
      range,
      propertiesListed: 1,
      propertiesBooked: 1,
      totalBookings: 1,
      pendingBookings: 1,
      successfulBookings: 0,
      cancelledBookings: 0,
      legacyNotStartedBookings: 0,
      visitRequests: 1,
      completedPropertyVisits: 0,
      recordedPropertyViews: 0,
      propertyViewsDataAvailableFrom: null,
      grossRentCollected: [{ currency: "BDT", amountMinor: 1_000 }],
      platformCommissionRevenue: [{ currency: "BDT", amountMinor: 100 }],
      ownerPayableLiability: [{ currency: "BDT", amountMinor: 900 }],
      clients: { totalAllTime: 1, newInRange: 1 },
      owners: { totalAllTime: 1, newInRange: 1 },
      mostViewedProperties: [{ rank: 1, propertyId: "p1", title: "Home", ownerId: "o1", count: 5 }],
      mostBookedProperties: [],
    };
    expect(superAdminAnalyticsSummarySchema.safeParse(validSummary).success).toBe(true);
    // No participant identity fields belong on the aggregate-only summary.
    expect(
      superAdminAnalyticsSummarySchema.safeParse({ ...validSummary, ownerEmail: "owner@example.com" }).success,
    ).toBe(false);
    expect(
      superAdminAnalyticsSummarySchema.safeParse({
        ...validSummary,
        mostBookedProperties: Array.from({ length: PLATFORM_POLICY.reporting.maximumTopResults + 1 }, (_, index) => ({
          rank: index + 1,
          propertyId: `p${index}`,
          title: "Home",
          ownerId: "o1",
          count: 1,
        })),
      }).success,
    ).toBe(false);

    expect(
      superAdminAnalyticsDrilldownQuerySchema.safeParse({ range: { kind: "YEAR", year: 2026 }, timezone: "Asia/Dhaka" })
        .success,
    ).toBe(true);
    const parsedDrilldownQuery = superAdminAnalyticsDrilldownQuerySchema.safeParse({
      range: { kind: "YEAR", year: 2026 },
      timezone: "Asia/Dhaka",
    });
    if (parsedDrilldownQuery.success) {
      expect(parsedDrilldownQuery.data).toMatchObject({ page: 1, limit: 25 });
    }

    const validDrilldown = {
      range,
      bookings: [
        {
          dealId: "d1",
          propertyId: "p1",
          propertyTitle: "Home",
          ownerDisplayName: "Owner",
          clientDisplayName: "Client",
          status: "AWAITING_PAYMENT",
          currency: "BDT",
          agreedRentAmountMinor: 1_000,
          commissionAmountMinor: 100,
          ownerPayoutAmountMinor: 900,
          createdAt: isoTimestamp,
        },
      ],
      page: 1,
      limit: 25,
      total: 1,
    };
    expect(superAdminAnalyticsDrilldownSchema.safeParse(validDrilldown).success).toBe(true);
    // Never carries an email/phone/other private contact field — display names only.
    expect(
      superAdminAnalyticsDrilldownSchema.safeParse({
        ...validDrilldown,
        bookings: [{ ...validDrilldown.bookings[0], ownerEmail: "owner@example.com" }],
      }).success,
    ).toBe(false);
  });

  it("shapes PCR-18 report rows/responses and reuses the shared range parser end to end", () => {
    const range = {
      kind: "MONTH" as const,
      startAt: isoTimestamp,
      endAt: isoTimestamp,
      timezone: "Asia/Dhaka" as const,
    };
    const meta = {
      reportType: "BOOKINGS" as const,
      generatedAt: isoTimestamp,
      range,
      filters: { reportType: "BOOKINGS" },
      dataAvailableFrom: null,
      currencies: ["BDT"] as const,
      schemaVersion: PLATFORM_POLICY.reports.schemaVersion,
      rowCount: 1,
    };
    expect(reportMetaSchema.safeParse(meta).success).toBe(true);
    // Schema version is frozen to the current policy value — a stale/future version must not validate.
    expect(reportMetaSchema.safeParse({ ...meta, schemaVersion: meta.schemaVersion + 1 }).success).toBe(false);

    const bookingRow = {
      dealId: "d1",
      propertyId: "p1",
      propertyTitle: "Home",
      ownerDisplayName: "Owner",
      clientDisplayName: "Client",
      status: "AWAITING_PAYMENT",
      currency: "BDT",
      agreedRentAmountMinor: 1_000,
      commissionAmountMinor: 100,
      ownerPayoutAmountMinor: 900,
      createdAt: isoTimestamp,
    };
    expect(bookingReportRowSchema.safeParse(bookingRow).success).toBe(true);
    expect(superAdminBookingsReportSchema.safeParse({ meta, page: 1, limit: 25, rows: [bookingRow] }).success).toBe(
      true,
    );

    const visitRow = {
      visitId: "v1",
      propertyId: "p1",
      propertyTitle: "Home",
      ownerDisplayName: "Owner",
      clientDisplayName: "Client",
      status: "VISITED",
      requestedAt: isoTimestamp,
      scheduledFor: isoTimestamp,
      visitedAt: isoTimestamp,
      officialOutcome: null,
    };
    expect(visitReportRowSchema.safeParse(visitRow).success).toBe(true);
    expect(
      superAdminVisitsReportSchema.safeParse({
        meta: { ...meta, reportType: "VISITS_AND_VIEWS" },
        page: 1,
        limit: 25,
        rows: [visitRow],
      }).success,
    ).toBe(true);

    const revenueRow = {
      dealId: "d1",
      propertyId: "p1",
      propertyTitle: "Home",
      ownerDisplayName: "Owner",
      currency: "BDT",
      rentCollectedAmountMinor: 1_000,
      commissionAmountMinor: 100,
      ownerPayoutAmountMinor: 900,
      confirmedAt: isoTimestamp,
    };
    expect(revenueReportRowSchema.safeParse(revenueRow).success).toBe(true);
    expect(
      superAdminRevenueReportSchema.safeParse({
        meta: { ...meta, reportType: "REVENUE" },
        page: 1,
        limit: 25,
        rows: [revenueRow],
      }).success,
    ).toBe(true);

    const clientOrOwnerRow = {
      userId: "u1",
      displayName: "Client",
      email: "client@example.com",
      role: "CLIENT",
      status: "ACTIVE",
      verificationStatus: null,
      createdAt: isoTimestamp,
    };
    expect(clientOrOwnerReportRowSchema.safeParse(clientOrOwnerRow).success).toBe(true);
    // Never a password hash or token field on a report row.
    expect(clientOrOwnerReportRowSchema.safeParse({ ...clientOrOwnerRow, passwordHash: "hash" }).success).toBe(false);
    expect(
      superAdminClientsAndOwnersReportSchema.safeParse({
        meta: { ...meta, reportType: "CLIENTS_AND_OWNERS" },
        page: 1,
        limit: 25,
        rows: [clientOrOwnerRow],
      }).success,
    ).toBe(true);

    const bookingDetailRow = {
      ...bookingRow,
      propertyAddress: "House 1, Road 2",
      agentDisplayName: "Agent One",
      visitedAt: isoTimestamp,
      contactReleasedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancellationReason: null,
    };
    expect(bookingDetailReportRowSchema.safeParse(bookingDetailRow).success).toBe(true);
    expect(
      superAdminBookingDetailsReportSchema.safeParse({
        meta: { ...meta, reportType: "BOOKING_DETAILS" },
        page: 1,
        limit: 25,
        rows: [bookingDetailRow],
      }).success,
    ).toBe(true);

    // The on-screen list query reuses the exact same discriminated range union as the export query.
    expect(
      superAdminReportListQuerySchema.safeParse({
        reportType: "BOOKINGS",
        range: { kind: "CUSTOM", startDate: "2026-01-01", endDate: "2026-01-02" },
        timezone: "Asia/Dhaka",
      }).success,
    ).toBe(true);
    expect(
      superAdminReportQuerySchema.safeParse({
        reportType: "BOOKINGS",
        range: { kind: "CUSTOM", startDate: "2026-01-01", endDate: "2027-06-01" },
        timezone: "Asia/Dhaka",
        format: "PDF",
      }).success,
    ).toBe(false); // exceeds the shared 366-day maximum custom range
  });
});

function publicUser() {
  return {
    id: "user_1",
    email: "client@example.com",
    name: "Client User",
    role: "CLIENT",
    status: "ACTIVE",
    emailVerifiedAt: isoTimestamp,
    verificationStatus: "APPROVED",
    phoneNumber: "+8801712345678",
    phoneVerifiedAt: isoTimestamp,
    permissions: [],
    createdAt: isoTimestamp,
    updatedAt: isoTimestamp,
  };
}

function money(amountMinor: number) {
  return { amountMinor, currency: "BDT" };
}

function publicProperty() {
  return {
    id: "property_1",
    ownerId: "user_2",
    title: "Sunny apartment",
    description: "A safe public property DTO.",
    rent: money(99_900),
    address: "123 Main Street",
    location: { type: "Point", coordinates: [90.4125, 23.8103] },
    type: "APARTMENT",
    status: "ACTIVE",
    bedrooms: 2,
    bathrooms: 1,
    amenities: ["Elevator"],
    imageUrls: ["https://res.cloudinary.com/demo/image/upload/sample.jpg"],
    createdAt: isoTimestamp,
    updatedAt: isoTimestamp,
  };
}

function publicVisit() {
  return {
    id: "visit_1",
    propertyId: "property_1",
    ownerId: "user_2",
    clientId: "user_1",
    status: "DATE_CONFIRMED",
    dateConfirmedAt: isoTimestamp,
    createdAt: isoTimestamp,
    updatedAt: isoTimestamp,
  };
}

function publicDeal() {
  return {
    id: "deal_1",
    propertyId: "property_1",
    ownerId: "user_2",
    clientId: "user_1",
    successfulVisitId: "visit_1",
    status: "AWAITING_PAYMENT",
    agreedRent: money(99_900),
    commissionAmount: money(9_990),
    ownerPayoutAmount: money(89_910),
    createdAt: isoTimestamp,
    updatedAt: isoTimestamp,
  };
}

function publicNotification() {
  return {
    id: "notification_1",
    recipientId: "user_1",
    type: "VISIT",
    title: "Visit date confirmed",
    body: "Your property visit date is confirmed.",
    route: "/visits/visit_1",
    readAt: null,
    createdAt: isoTimestamp,
  };
}
