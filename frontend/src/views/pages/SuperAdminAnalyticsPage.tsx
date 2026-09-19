import type { ElementType } from "react";
import { Link } from "react-router-dom";

import { useSuperAdminAnalyticsController } from "../../controllers/analytics/use-super-admin-analytics-controller";
import { formatRentAmount } from "../../shared/rent-formatter";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";
import { DashboardStatsCard } from "../components/dashboard/DashboardStatsCard";
import { RangeFilterFields } from "../components/shared/RangeFilterFields";
import {
  Ban,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  HandCoins,
  MapPin,
  UsersRound,
  Wallet,
} from "lucide-react";

/** Platform-wide Super Admin analytics: a date-filtered aggregate summary plus a booking drill-down. */
export function SuperAdminAnalyticsPage() {
  const controller = useSuperAdminAnalyticsController();
  const summary = controller.summary.data;

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Super Admin only</p>
        <h1 className="mt-3 font-serif text-5xl">Platform analytics</h1>
        <p className="mt-3 max-w-3xl text-[var(--color-text-subtle)]">
          Every figure below is derived only from persisted application data for the selected range, normalized to the
          Asia/Dhaka reporting clock. Revenue means confirmed commission-ledger accounting, not provider settlement.
        </p>

        <RangeFilterForm controller={controller} />

        {controller.summary.isPending ? <LoadingIndicator label="Loading platform analytics…" /> : null}

        {controller.summary.isError ? (
          <AsyncError
            title="Analytics unavailable"
            message={controller.summaryErrorMessage ?? "Analytics could not be loaded."}
            onRetry={() => void controller.summary.refetch()}
          />
        ) : null}

        {summary ? (
          <div className="mt-8 space-y-10">
            <p className="text-sm text-[var(--color-text-subtle)]" aria-live="polite">
              Showing {summary.range.kind === "MONTH" ? "month" : summary.range.kind === "YEAR" ? "year" : "custom"}{" "}
              range from {new Date(summary.range.startAt).toLocaleString()} to{" "}
              {new Date(summary.range.endAt).toLocaleString()} ({summary.range.timezone}).
              {controller.summary.isFetching ? " Refreshing…" : ""}
            </p>

            <section aria-labelledby="listings-bookings-heading">
              <h2 id="listings-bookings-heading" className="font-serif text-2xl">
                Listings and bookings
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                <DashboardStatsCard icon={Building2} value={summary.propertiesListed} label="Properties listed" />
                <DashboardStatsCard icon={MapPin} value={summary.propertiesBooked} label="Properties booked" />
                <DashboardStatsCard icon={BarChart3} value={summary.totalBookings} label="Total bookings" />
                <DashboardStatsCard icon={Clock} value={summary.pendingBookings} label="Pending bookings" />
                <DashboardStatsCard
                  icon={CheckCircle2}
                  value={summary.successfulBookings}
                  label="Successful bookings"
                />
                <DashboardStatsCard icon={Ban} value={summary.cancelledBookings} label="Cancelled bookings" />
                <DashboardStatsCard
                  icon={Ban}
                  value={summary.legacyNotStartedBookings}
                  label="Legacy not-started (unrelabelled)"
                />
              </div>
            </section>

            <section aria-labelledby="visits-views-heading">
              <h2 id="visits-views-heading" className="font-serif text-2xl">
                Visits and views
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                <DashboardStatsCard icon={CalendarClock} value={summary.visitRequests} label="Visit requests" />
                <DashboardStatsCard
                  icon={CheckCircle2}
                  value={summary.completedPropertyVisits}
                  label="Completed property visits"
                />
                <DashboardStatsCard icon={Eye} value={summary.recordedPropertyViews} label="Recorded property views" />
              </div>
              <p className="mt-2 text-xs text-[var(--color-text-subtle)]">
                {summary.propertyViewsDataAvailableFrom
                  ? `Page-view counting is privacy-minimal and available from ${summary.propertyViewsDataAvailableFrom}. It counts eligible page views, not unique visitors.`
                  : "No property view has been recorded yet."}
              </p>
            </section>

            <section aria-labelledby="revenue-heading">
              <h2 id="revenue-heading" className="font-serif text-2xl">
                Revenue
              </h2>
              <div className="mt-4 overflow-x-auto border border-[var(--color-border)]">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <caption className="sr-only">Confirmed ledger revenue by currency for the selected range</caption>
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                      <th scope="col" className="p-3 font-medium">
                        Metric
                      </th>
                      <th scope="col" className="p-3 font-medium">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <CurrencyRow icon={HandCoins} label="Gross rent collected" amounts={summary.grossRentCollected} />
                    <CurrencyRow
                      icon={BarChart3}
                      label="Platform commission revenue"
                      amounts={summary.platformCommissionRevenue}
                    />
                    <CurrencyRow
                      icon={Wallet}
                      label="Owner payable liability"
                      amounts={summary.ownerPayableLiability}
                    />
                  </tbody>
                </table>
              </div>
            </section>

            <section aria-labelledby="people-heading">
              <h2 id="people-heading" className="font-serif text-2xl">
                Clients and Owners
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
                <DashboardStatsCard icon={UsersRound} value={summary.clients.totalAllTime} label="Clients (all time)" />
                <DashboardStatsCard icon={UsersRound} value={summary.clients.newInRange} label="New Clients in range" />
                <DashboardStatsCard icon={UsersRound} value={summary.owners.totalAllTime} label="Owners (all time)" />
                <DashboardStatsCard icon={UsersRound} value={summary.owners.newInRange} label="New Owners in range" />
              </div>
            </section>

            <TopPropertiesTable
              title="Most booked properties"
              rows={summary.mostBookedProperties}
              countLabel="Bookings"
            />
            <TopPropertiesTable title="Most viewed properties" rows={summary.mostViewedProperties} countLabel="Views" />

            <BookingsDrilldown controller={controller} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function RangeFilterForm({ controller }: { controller: ReturnType<typeof useSuperAdminAnalyticsController> }) {
  return (
    <form
      className="mt-8 grid gap-4 border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:grid-cols-3"
      onSubmit={(event) => event.preventDefault()}
      aria-label="Reporting range filter"
    >
      <RangeFilterFields
        rangeKind={controller.rangeKind}
        setRangeKind={controller.setRangeKind}
        month={controller.month}
        setMonth={controller.setMonth}
        year={controller.year}
        setYear={controller.setYear}
        startDate={controller.startDate}
        setStartDate={controller.setStartDate}
        endDate={controller.endDate}
        setEndDate={controller.setEndDate}
      />
    </form>
  );
}

function CurrencyRow({
  icon: Icon,
  label,
  amounts,
}: {
  icon: ElementType;
  label: string;
  amounts: Array<{ currency: string; amountMinor: number }>;
}) {
  return (
    <tr className="border-b border-[var(--color-border)] last:border-0">
      <td className="p-3">
        <span className="inline-flex items-center gap-2">
          <Icon className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
          {label}
        </span>
      </td>
      <td className="p-3">
        {amounts.length
          ? amounts.map((amount) => formatRentAmount(amount.amountMinor)).join(", ")
          : "No confirmed activity"}
      </td>
    </tr>
  );
}

function TopPropertiesTable({
  title,
  rows,
  countLabel,
}: {
  title: string;
  rows: Array<{ rank: number; propertyId: string; title: string; count: number }>;
  countLabel: string;
}) {
  return (
    <section aria-labelledby={`${title.replaceAll(" ", "-").toLowerCase()}-heading`}>
      <h2 id={`${title.replaceAll(" ", "-").toLowerCase()}-heading`} className="font-serif text-2xl">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-4 border border-[var(--color-border)] p-5 text-[var(--color-text-subtle)]">
          No data for this range yet.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto border border-[var(--color-border)]">
          <table className="w-full min-w-[420px] text-left text-sm">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                <th scope="col" className="p-3 font-medium">
                  Rank
                </th>
                <th scope="col" className="p-3 font-medium">
                  Property
                </th>
                <th scope="col" className="p-3 font-medium">
                  {countLabel}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.propertyId} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="p-3">{row.rank}</td>
                  <td className="p-3">
                    <Link to={`/properties/${row.propertyId}`} className="underline">
                      {row.title}
                    </Link>
                  </td>
                  <td className="p-3">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function BookingsDrilldown({ controller }: { controller: ReturnType<typeof useSuperAdminAnalyticsController> }) {
  const data = controller.drilldown.data;
  const hasNextPage = data ? controller.page * data.limit < data.total : false;

  return (
    <section aria-labelledby="drilldown-heading">
      <h2 id="drilldown-heading" className="font-serif text-2xl">
        Booking drill-down
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-[var(--color-text-subtle)]">
        Identity and financial detail per booking.
      </p>

      {!controller.drilldownRequested ? (
        <button
          type="button"
          onClick={controller.requestDrilldown}
          className="mt-4 border border-[var(--color-border)] px-4 py-2 text-sm"
        >
          Load booking drill-down
        </button>
      ) : null}

      {controller.drilldownRequested && controller.drilldown.isPending ? (
        <LoadingIndicator label="Loading booking drill-down…" compact />
      ) : null}

      {controller.drilldownRequested && controller.drilldown.isError ? (
        <div className="mt-4">
          <AsyncError
            title="Booking drill-down unavailable"
            message={controller.drilldownErrorMessage ?? "The booking drill-down could not be loaded."}
            onRetry={() => void controller.drilldown.refetch()}
          />
        </div>
      ) : null}

      {data ? (
        <div className="mt-4">
          <div className="overflow-x-auto border border-[var(--color-border)]">
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="sr-only">Paginated bookings within the selected range</caption>
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                  <th scope="col" className="p-3 font-medium">
                    Property
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Owner
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Client
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Agreed rent
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Commission
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Owner payout
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.bookings.length === 0 ? (
                  <tr>
                    <td className="p-3 text-[var(--color-text-subtle)]" colSpan={7}>
                      No bookings in this range.
                    </td>
                  </tr>
                ) : (
                  data.bookings.map((booking) => (
                    <tr key={booking.dealId} className="border-b border-[var(--color-border)] last:border-0">
                      <td className="p-3">{booking.propertyTitle}</td>
                      <td className="p-3">{booking.ownerDisplayName}</td>
                      <td className="p-3">{booking.clientDisplayName}</td>
                      <td className="p-3">{booking.status.replaceAll("_", " ")}</td>
                      <td className="p-3">{formatRentAmount(booking.agreedRentAmountMinor)}</td>
                      <td className="p-3">{formatRentAmount(booking.commissionAmountMinor)}</td>
                      <td className="p-3">{formatRentAmount(booking.ownerPayoutAmountMinor)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-3 text-sm">
            <button
              type="button"
              disabled={controller.page <= 1}
              onClick={controller.previousPage}
              className="border border-[var(--color-border)] px-3 py-1.5 disabled:opacity-50"
            >
              Previous
            </button>
            <span>
              Page {controller.page} · {data.total} total
            </span>
            <button
              type="button"
              disabled={!hasNextPage}
              onClick={controller.nextPage}
              className="border border-[var(--color-border)] px-3 py-1.5 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
