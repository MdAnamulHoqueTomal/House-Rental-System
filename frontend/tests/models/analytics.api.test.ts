import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getSuperAdminAnalyticsBookingsDrilldown,
  getSuperAdminAnalyticsSummary,
} from "../../src/models/api/analytics.api";

describe("analytics API transport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests the summary with a flat, normalized MONTH range query", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              range: {
                kind: "MONTH",
                startAt: "2024-01-01T00:00:00.000Z",
                endAt: "2024-01-31T23:59:59.999Z",
                timezone: "Asia/Dhaka",
              },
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
              grossRentCollected: [],
              platformCommissionRevenue: [],
              ownerPayableLiability: [],
              clients: { totalAllTime: 1, newInRange: 1 },
              owners: { totalAllTime: 1, newInRange: 1 },
              mostViewedProperties: [],
              mostBookedProperties: [],
            },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getSuperAdminAnalyticsSummary({ kind: "MONTH", month: "2024-01" }, 10);

    expect(result.totalBookings).toBe(1);
    const [url] = fetchMock.mock.calls[0]!;
    const parsed = new URL(String(url));
    expect(parsed.pathname).toMatch(/\/super-admin\/analytics\/summary$/);
    expect(parsed.searchParams.get("kind")).toBe("MONTH");
    expect(parsed.searchParams.get("month")).toBe("2024-01");
    expect(parsed.searchParams.get("timezone")).toBe("Asia/Dhaka");
    expect(parsed.searchParams.get("topLimit")).toBe("10");
  });

  it("requests the bookings drill-down with a flat CUSTOM range and pagination query", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              range: {
                kind: "CUSTOM",
                startAt: "2024-01-01T00:00:00.000Z",
                endAt: "2024-01-02T23:59:59.999Z",
                timezone: "Asia/Dhaka",
              },
              bookings: [],
              page: 2,
              limit: 25,
              total: 30,
            },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getSuperAdminAnalyticsBookingsDrilldown(
      { kind: "CUSTOM", startDate: "2024-01-01", endDate: "2024-01-02" },
      2,
      25,
    );

    expect(result.total).toBe(30);
    const [url] = fetchMock.mock.calls[0]!;
    const parsed = new URL(String(url));
    expect(parsed.pathname).toMatch(/\/super-admin\/analytics\/bookings$/);
    expect(parsed.searchParams.get("kind")).toBe("CUSTOM");
    expect(parsed.searchParams.get("startDate")).toBe("2024-01-01");
    expect(parsed.searchParams.get("endDate")).toBe("2024-01-02");
    expect(parsed.searchParams.get("page")).toBe("2");
    expect(parsed.searchParams.get("limit")).toBe("25");
  });
});
