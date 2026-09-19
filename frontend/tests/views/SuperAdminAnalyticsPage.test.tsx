import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { SuperAdminAnalyticsPage } from "../../src/views/pages/SuperAdminAnalyticsPage";

const state = vi.hoisted(() => ({ controller: null as unknown }));

vi.mock("../../src/controllers/analytics/use-super-admin-analytics-controller", () => ({
  useSuperAdminAnalyticsController: () => state.controller,
}));

describe("SuperAdminAnalyticsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.controller = baseController();
  });

  it("shows a loading state while the summary is pending", () => {
    state.controller = baseController({
      summary: { isPending: true, isError: false, isFetching: false, data: undefined, refetch: vi.fn() },
    });
    renderPage();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows a recoverable error when the summary fails", () => {
    state.controller = baseController({
      summary: { isPending: false, isError: true, isFetching: false, data: undefined, refetch: vi.fn() },
      summaryErrorMessage: "Analytics could not be loaded.",
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Analytics could not be loaded.");
  });

  it("renders every metric from the contract once the summary loads", () => {
    state.controller = baseController({
      summary: { isPending: false, isError: false, isFetching: false, data: summaryFixture(), refetch: vi.fn() },
    });
    renderPage();

    expect(screen.getByText("Properties listed")).toBeInTheDocument();
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    expect(screen.getByText("Recorded property views")).toBeInTheDocument();
    expect(screen.getByText(/available from 2024-05-01/)).toBeInTheDocument();
    expect(screen.getByText((content) => content.replaceAll(/\s/g, " ") === "BDT 3,000")).toBeInTheDocument();
    const propertyLinks = screen.getAllByRole("link", { name: "Landmark villa" });
    expect(propertyLinks.length).toBeGreaterThan(0);
    for (const link of propertyLinks) expect(link).toHaveAttribute("href", "/properties/property-1");
  });

  it("requests the booking drill-down only after the button is clicked", () => {
    const requestDrilldown = vi.fn();
    state.controller = baseController({
      summary: { isPending: false, isError: false, isFetching: false, data: summaryFixture(), refetch: vi.fn() },
      requestDrilldown,
    });
    renderPage();

    const button = screen.getByRole("button", { name: "Load booking drill-down" });
    fireEvent.click(button);
    expect(requestDrilldown).toHaveBeenCalledOnce();
  });

  it("shows a recoverable error when the booking drill-down cannot be loaded", () => {
    state.controller = baseController({
      summary: { isPending: false, isError: false, isFetching: false, data: summaryFixture(), refetch: vi.fn() },
      drilldownRequested: true,
      drilldown: { isPending: false, isError: true, data: undefined, refetch: vi.fn() },
      drilldownErrorMessage: "The booking drill-down could not be loaded.",
    });
    renderPage();

    expect(screen.getByText("The booking drill-down could not be loaded.")).toBeInTheDocument();
  });

  it("renders the paginated bookings table with safe participant fields once loaded", () => {
    state.controller = baseController({
      summary: { isPending: false, isError: false, isFetching: false, data: summaryFixture(), refetch: vi.fn() },
      drilldownRequested: true,
      drilldown: {
        isPending: false,
        isError: false,
        refetch: vi.fn(),
        data: {
          range: summaryFixture().range,
          bookings: [
            {
              dealId: "deal-1",
              propertyId: "property-1",
              propertyTitle: "Landmark villa",
              ownerDisplayName: "Owner One",
              clientDisplayName: "Client One",
              status: "AWAITING_PAYMENT",
              currency: "BDT",
              agreedRentAmountMinor: 100_000,
              commissionAmountMinor: 20_000,
              ownerPayoutAmountMinor: 180_000,
              createdAt: "2024-06-10T00:00:00.000Z",
            },
          ],
          page: 1,
          limit: 25,
          total: 1,
        },
      },
    });
    renderPage();

    expect(screen.getByText("Owner One")).toBeInTheDocument();
    expect(screen.getByText("Client One")).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <SuperAdminAnalyticsPage />
    </MemoryRouter>,
  );
}

function summaryFixture() {
  return {
    range: {
      kind: "MONTH" as const,
      startAt: "2024-05-31T18:00:00.000Z",
      endAt: "2024-06-30T17:59:59.999Z",
      timezone: "Asia/Dhaka" as const,
    },
    propertiesListed: 3,
    propertiesBooked: 3,
    totalBookings: 3,
    pendingBookings: 1,
    successfulBookings: 1,
    cancelledBookings: 1,
    legacyNotStartedBookings: 0,
    visitRequests: 4,
    completedPropertyVisits: 2,
    recordedPropertyViews: 12,
    propertyViewsDataAvailableFrom: "2024-05-01",
    grossRentCollected: [{ currency: "BDT", amountMinor: 300_000 }],
    platformCommissionRevenue: [{ currency: "BDT", amountMinor: 30_000 }],
    ownerPayableLiability: [{ currency: "BDT", amountMinor: 270_000 }],
    clients: { totalAllTime: 5, newInRange: 2 },
    owners: { totalAllTime: 4, newInRange: 1 },
    mostViewedProperties: [
      { rank: 1, propertyId: "property-1", title: "Landmark villa", ownerId: "owner-1", count: 12 },
    ],
    mostBookedProperties: [
      { rank: 1, propertyId: "property-1", title: "Landmark villa", ownerId: "owner-1", count: 3 },
    ],
  };
}

function baseController(overrides: Record<string, unknown> = {}) {
  return {
    rangeKind: "MONTH",
    setRangeKind: vi.fn(),
    month: "2024-06",
    setMonth: vi.fn(),
    year: 2024,
    setYear: vi.fn(),
    startDate: "2024-06-01",
    setStartDate: vi.fn(),
    endDate: "2024-06-01",
    setEndDate: vi.fn(),
    summary: { isPending: false, isError: false, isFetching: false, data: undefined, refetch: vi.fn() },
    summaryErrorMessage: null,
    drilldown: { isPending: false, isError: false, data: undefined, refetch: vi.fn() },
    drilldownRequested: false,
    requestDrilldown: vi.fn(),
    drilldownErrorMessage: null,
    page: 1,
    nextPage: vi.fn(),
    previousPage: vi.fn(),
    ...overrides,
  };
}
