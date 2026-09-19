import type { AnalyticsRangeDto, ReportRangeKind } from "@rental/contracts";
import { PLATFORM_POLICY } from "@rental/contracts";

import { HttpError } from "./http-error.js";

/** Bangladesh Standard Time is a fixed UTC+6 offset with no daylight-saving adjustment. */
const DHAKA_OFFSET_MS = 6 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface ResolvedAnalyticsRange {
  kind: ReportRangeKind;
  /** Inclusive UTC instant marking the first millisecond of the range. */
  startAt: Date;
  /** Inclusive UTC instant marking the last millisecond of the range. */
  endAt: Date;
  /** Asia/Dhaka local calendar day (YYYY-MM-DD) containing `startAt`. */
  startDateKey: string;
  /** Asia/Dhaka local calendar day (YYYY-MM-DD) containing `endAt`. */
  endDateKey: string;
}

/** Formats the Asia/Dhaka local calendar day containing a UTC instant. */
export function dhakaDateKeyFor(instant: Date): string {
  const shifted = new Date(instant.getTime() + DHAKA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dhakaLocalMidnightUtc(year: number, monthIndex0: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex0, day) - DHAKA_OFFSET_MS);
}

/**
 * Converts one shared-contract analytics range into concrete UTC boundaries, anchored to the
 * Asia/Dhaka reporting clock. Rejects a range that has not started yet — analytics never
 * fabricates future data. Custom-range span and inverted-range rejection are already enforced
 * by `analyticsRangeSchema`; this only resolves valid ranges to instants.
 */
export function resolveAnalyticsRangeUtc(range: AnalyticsRangeDto, now: Date = new Date()): ResolvedAnalyticsRange {
  let startAt: Date;
  let endAtExclusive: Date;

  if (range.kind === "MONTH") {
    const [yearPart, monthPart] = range.month.split("-");
    const year = Number(yearPart);
    const month = Number(monthPart);
    startAt = dhakaLocalMidnightUtc(year, month - 1, 1);
    endAtExclusive = month === 12 ? dhakaLocalMidnightUtc(year + 1, 0, 1) : dhakaLocalMidnightUtc(year, month, 1);
  } else if (range.kind === "YEAR") {
    startAt = dhakaLocalMidnightUtc(range.year, 0, 1);
    endAtExclusive = dhakaLocalMidnightUtc(range.year + 1, 0, 1);
  } else {
    const [startYear, startMonth, startDay] = range.startDate.split("-").map(Number) as [number, number, number];
    const [endYear, endMonth, endDay] = range.endDate.split("-").map(Number) as [number, number, number];
    startAt = dhakaLocalMidnightUtc(startYear, startMonth - 1, startDay);
    const endLocalMidnight = dhakaLocalMidnightUtc(endYear, endMonth - 1, endDay);
    endAtExclusive = new Date(endLocalMidnight.getTime() + DAY_MS);
  }

  if (startAt.getTime() > now.getTime()) {
    throw new HttpError(422, "ANALYTICS_RANGE_IN_FUTURE", "The selected reporting range has not started yet.");
  }

  const endAt = new Date(endAtExclusive.getTime() - 1);
  return {
    kind: range.kind,
    startAt,
    endAt,
    startDateKey: dhakaDateKeyFor(startAt),
    endDateKey: dhakaDateKeyFor(endAt),
  };
}

export function normalizedRangeEcho(resolved: ResolvedAnalyticsRange) {
  return {
    kind: resolved.kind,
    startAt: resolved.startAt.toISOString(),
    endAt: resolved.endAt.toISOString(),
    timezone: PLATFORM_POLICY.reporting.timezone,
  };
}
