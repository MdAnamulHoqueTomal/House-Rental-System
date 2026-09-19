import type { AnalyticsRangeDto } from "@rental/contracts";

export interface RangeFilterFieldsProps {
  rangeKind: AnalyticsRangeDto["kind"];
  setRangeKind: (kind: AnalyticsRangeDto["kind"]) => void;
  month: string;
  setMonth: (value: string) => void;
  year: number;
  setYear: (value: number) => void;
  startDate: string;
  setStartDate: (value: string) => void;
  endDate: string;
  setEndDate: (value: string) => void;
}

/** Shared Month/Year/Custom range filter fields for the Super Admin analytics and reports pages. */
export function RangeFilterFields({
  rangeKind,
  setRangeKind,
  month,
  setMonth,
  year,
  setYear,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
}: RangeFilterFieldsProps) {
  return (
    <>
      <fieldset className="md:col-span-3">
        <legend className="text-sm font-medium">Range</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {(["MONTH", "YEAR", "CUSTOM"] as const).map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm">
              <input type="radio" name="range-kind" checked={rangeKind === kind} onChange={() => setRangeKind(kind)} />
              {kind === "MONTH" ? "Month" : kind === "YEAR" ? "Year" : "Custom"}
            </label>
          ))}
        </div>
      </fieldset>

      {rangeKind === "MONTH" ? (
        <label className="text-sm">
          Month
          <input
            type="month"
            required
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
          />
        </label>
      ) : null}

      {rangeKind === "YEAR" ? (
        <label className="text-sm">
          Year
          <input
            type="number"
            required
            min={1970}
            max={9999}
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
          />
        </label>
      ) : null}

      {rangeKind === "CUSTOM" ? (
        <>
          <label className="text-sm">
            Start date
            <input
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
            />
          </label>
          <label className="text-sm">
            End date
            <input
              type="date"
              required
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
            />
          </label>
        </>
      ) : null}
    </>
  );
}
