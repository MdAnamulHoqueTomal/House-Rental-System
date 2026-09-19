import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accessTokenStore } from "../../src/models/auth/access-token.store";
import { downloadSuperAdminReportPdf, getSuperAdminReportList } from "../../src/models/api/report.api";
import { ApiRequestError } from "../../src/models/api/api-client";

describe("report API transport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    accessTokenStore.clear();
  });

  it("requests the on-screen report list with a flat reportType/range/pagination query", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              meta: {
                reportType: "BOOKINGS",
                generatedAt: "2024-06-15T00:00:00.000Z",
                range: {
                  kind: "MONTH",
                  startAt: "2024-06-01T00:00:00.000Z",
                  endAt: "2024-06-30T23:59:59.999Z",
                  timezone: "Asia/Dhaka",
                },
                filters: { reportType: "BOOKINGS" },
                dataAvailableFrom: null,
                currencies: ["BDT"],
                schemaVersion: 1,
                rowCount: 0,
              },
              page: 1,
              limit: 25,
              rows: [],
            },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getSuperAdminReportList("BOOKINGS", { kind: "MONTH", month: "2024-06" }, 1, 25);

    expect(result.meta.reportType).toBe("BOOKINGS");
    const [url] = fetchMock.mock.calls[0]!;
    const parsed = new URL(String(url));
    expect(parsed.pathname).toMatch(/\/super-admin\/reports$/);
    expect(parsed.searchParams.get("reportType")).toBe("BOOKINGS");
    expect(parsed.searchParams.get("kind")).toBe("MONTH");
    expect(parsed.searchParams.get("month")).toBe("2024-06");
    expect(parsed.searchParams.get("page")).toBe("1");
    expect(parsed.searchParams.get("limit")).toBe("25");
  });

  describe("downloadSuperAdminReportPdf", () => {
    beforeEach(() => {
      accessTokenStore.set("test-access-token");
    });

    it("fetches the export URL with the bearer token and returns a parsed filename", async () => {
      const pdfBody = "Deal ID,Property\r\nd1,Home\r\n";
      const fetchMock = vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(pdfBody, {
            status: 200,
            headers: {
              "content-type": "application/pdf",
              "content-disposition": 'attachment; filename="bookings-report-2024-06.pdf"',
            },
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await downloadSuperAdminReportPdf("BOOKINGS", { kind: "MONTH", month: "2024-06" });

      expect(result.filename).toBe("bookings-report-2024-06.pdf");
      expect(await result.blob.text()).toBe(pdfBody);

      const [url, init] = fetchMock.mock.calls[0]!;
      const parsed = new URL(String(url));
      expect(parsed.pathname).toMatch(/\/super-admin\/reports\/export$/);
      expect(parsed.searchParams.get("format")).toBe("PDF");
      const headers = new Headers((init as RequestInit).headers);
      expect(headers.get("authorization")).toBe("Bearer test-access-token");
    });

    it("falls back to a default filename when Content-Disposition is missing", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(new Response("%PDF-", { status: 200, headers: { "content-type": "application/pdf" } })),
      );
      const result = await downloadSuperAdminReportPdf("REVENUE", { kind: "YEAR", year: 2024 });
      expect(result.filename).toBe("report.pdf");
    });

    it("throws an ApiRequestError built from the JSON error envelope on a non-2xx response", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              error: {
                code: "REPORT_EXPORT_ROW_LIMIT_EXCEEDED",
                message: "Too many rows.",
                details: [],
                requestId: "r1",
              },
            }),
            { status: 422 },
          ),
        ),
      );

      await expect(downloadSuperAdminReportPdf("BOOKINGS", { kind: "MONTH", month: "2024-06" })).rejects.toSatisfy(
        (error: unknown) => error instanceof ApiRequestError && error.error.code === "REPORT_EXPORT_ROW_LIMIT_EXCEEDED",
      );
    });
  });
});
