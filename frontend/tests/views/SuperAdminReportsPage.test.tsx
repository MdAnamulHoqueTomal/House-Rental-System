import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { SuperAdminReportsPage } from "../../src/views/pages/SuperAdminReportsPage";

const state = vi.hoisted(() => ({ controller: null as unknown }));

vi.mock("../../src/controllers/reports/use-super-admin-reports-controller", () => ({
  useSuperAdminReportsController: () => state.controller,
}));

describe("SuperAdminReportsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.controller = baseController();
  });

  it("shows a loading state while the report list is pending", () => {
    state.controller = baseController({
      list: { isPending: true, isError: false, isFetching: false, data: undefined, refetch: vi.fn() },
    });
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Loading report…");
  });

  it("shows a recoverable error when the report list cannot be loaded", () => {
    state.controller = baseController({
      list: { isPending: false, isError: true, isFetching: false, data: undefined, refetch: vi.fn() },
      listErrorMessage: "The report could not be loaded.",
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("The report could not be loaded.");
  });

  it("renders the BOOKINGS report table with the expected columns and row values", () => {
    state.controller = baseController({
      list: { isPending: false, isError: false, isFetching: false, refetch: vi.fn(), data: bookingsFixture() },
    });
    renderPage();

    expect(screen.getByText("Generated", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Property" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Commission" })).toBeInTheDocument();
    expect(screen.getByText("Landmark villa")).toBeInTheDocument();
    expect(screen.getByText("Owner One")).toBeInTheDocument();
  });

  it("triggers the PDF export when Download PDF is clicked", () => {
    const exportPdf = vi.fn();
    state.controller = baseController({
      list: { isPending: false, isError: false, isFetching: false, refetch: vi.fn(), data: bookingsFixture() },
      exportPdf,
    });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    expect(exportPdf).toHaveBeenCalledOnce();
  });

  it("shows the export error when the PDF export fails", () => {
    state.controller = baseController({
      list: { isPending: false, isError: false, isFetching: false, refetch: vi.fn(), data: bookingsFixture() },
      pdfExport: { isPending: false, isError: true, isSuccess: false },
      pdfExportErrorMessage: "The report export could not be completed.",
    });
    renderPage();

    expect(screen.getByText("Export unavailable")).toBeInTheDocument();
    expect(screen.getByText("The report export could not be completed.")).toBeInTheDocument();
  });

  it("switches report type through the selector", () => {
    const setReportType = vi.fn();
    state.controller = baseController({ setReportType });
    renderPage();

    fireEvent.change(screen.getByLabelText("Report type"), { target: { value: "REVENUE" } });
    expect(setReportType).toHaveBeenCalledWith("REVENUE");
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <SuperAdminReportsPage />
    </MemoryRouter>,
  );
}

function bookingsFixture() {
  return {
    meta: {
      reportType: "BOOKINGS",
      generatedAt: "2024-06-15T00:00:00.000Z",
      range: {
        kind: "MONTH",
        startAt: "2024-05-31T18:00:00.000Z",
        endAt: "2024-06-30T17:59:59.999Z",
        timezone: "Asia/Dhaka",
      },
      filters: { reportType: "BOOKINGS" },
      dataAvailableFrom: null,
      currencies: ["BDT"],
      schemaVersion: 1,
      rowCount: 1,
    },
    page: 1,
    limit: 25,
    rows: [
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
  };
}

function baseController(overrides: Record<string, unknown> = {}) {
  return {
    reportType: "BOOKINGS",
    setReportType: vi.fn(),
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
    list: { isPending: false, isError: false, isFetching: false, data: undefined, refetch: vi.fn() },
    listErrorMessage: null,
    page: 1,
    nextPage: vi.fn(),
    previousPage: vi.fn(),
    pdfExport: { isPending: false, isError: false, isSuccess: false },
    pdfExportErrorMessage: null,
    exportPdf: vi.fn(),
    ...overrides,
  };
}
