import { describe, expect, it } from "vitest";

import { HttpError } from "../../src/utils/http-error";
import { dhakaDateKeyFor, normalizedRangeEcho, resolveAnalyticsRangeUtc } from "../../src/utils/analytics-range";

const FIXED_NOW = new Date("2024-06-15T12:00:00.000Z");

describe("resolveAnalyticsRangeUtc", () => {
  it("resolves a MONTH range to Asia/Dhaka (UTC+6) local boundaries", () => {
    const resolved = resolveAnalyticsRangeUtc({ kind: "MONTH", month: "2024-01" }, FIXED_NOW);
    expect(resolved.startAt.toISOString()).toBe("2023-12-31T18:00:00.000Z");
    expect(resolved.endAt.toISOString()).toBe("2024-01-31T17:59:59.999Z");
    expect(resolved.startDateKey).toBe("2024-01-01");
    expect(resolved.endDateKey).toBe("2024-01-31");
  });

  it("rolls a December MONTH range over into the following year", () => {
    const resolved = resolveAnalyticsRangeUtc({ kind: "MONTH", month: "2023-12" }, FIXED_NOW);
    expect(resolved.startAt.toISOString()).toBe("2023-11-30T18:00:00.000Z");
    expect(resolved.endAt.toISOString()).toBe("2023-12-31T17:59:59.999Z");
  });

  it("resolves a YEAR range to Asia/Dhaka local boundaries", () => {
    const resolved = resolveAnalyticsRangeUtc({ kind: "YEAR", year: 2023 }, FIXED_NOW);
    expect(resolved.startAt.toISOString()).toBe("2022-12-31T18:00:00.000Z");
    expect(resolved.endAt.toISOString()).toBe("2023-12-31T17:59:59.999Z");
  });

  it("resolves a CUSTOM range inclusive of the full end date, spanning a leap-year boundary", () => {
    const resolved = resolveAnalyticsRangeUtc(
      { kind: "CUSTOM", startDate: "2024-03-01", endDate: "2024-03-02" },
      FIXED_NOW,
    );
    expect(resolved.startAt.toISOString()).toBe("2024-02-29T18:00:00.000Z");
    expect(resolved.endAt.toISOString()).toBe("2024-03-02T17:59:59.999Z");
    expect(resolved.startDateKey).toBe("2024-03-01");
    expect(resolved.endDateKey).toBe("2024-03-02");
  });

  it("resolves a single-day CUSTOM range to exactly one local day", () => {
    const resolved = resolveAnalyticsRangeUtc(
      { kind: "CUSTOM", startDate: "2024-03-01", endDate: "2024-03-01" },
      FIXED_NOW,
    );
    expect(resolved.endAt.getTime() - resolved.startAt.getTime()).toBe(24 * 60 * 60_000 - 1);
  });

  it("rejects a range that has not started yet", () => {
    expect(() => resolveAnalyticsRangeUtc({ kind: "YEAR", year: 2030 }, FIXED_NOW)).toThrow(HttpError);
    try {
      resolveAnalyticsRangeUtc({ kind: "YEAR", year: 2030 }, FIXED_NOW);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).code).toBe("ANALYTICS_RANGE_IN_FUTURE");
      expect((error as HttpError).status).toBe(422);
    }
  });

  it("allows the current, still-in-progress month", () => {
    expect(() => resolveAnalyticsRangeUtc({ kind: "MONTH", month: "2024-06" }, FIXED_NOW)).not.toThrow();
  });
});

describe("dhakaDateKeyFor", () => {
  it("maps a UTC instant just before local midnight to the earlier local day", () => {
    // 2024-01-01T17:59:59.999Z is 2024-01-01T23:59:59.999+06:00 in Asia/Dhaka.
    expect(dhakaDateKeyFor(new Date("2024-01-01T17:59:59.999Z"))).toBe("2024-01-01");
  });

  it("maps a UTC instant exactly at local midnight to the new local day", () => {
    // 2024-01-01T18:00:00.000Z is 2024-01-02T00:00:00.000+06:00 in Asia/Dhaka.
    expect(dhakaDateKeyFor(new Date("2024-01-01T18:00:00.000Z"))).toBe("2024-01-02");
  });
});

describe("normalizedRangeEcho", () => {
  it("echoes the resolved boundaries with the fixed reporting timezone", () => {
    const resolved = resolveAnalyticsRangeUtc({ kind: "MONTH", month: "2024-01" }, FIXED_NOW);
    expect(normalizedRangeEcho(resolved)).toEqual({
      kind: "MONTH",
      startAt: "2023-12-31T18:00:00.000Z",
      endAt: "2024-01-31T17:59:59.999Z",
      timezone: "Asia/Dhaka",
    });
  });
});
