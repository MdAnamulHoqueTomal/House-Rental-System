import type { DashboardMetricKey } from "@rental/contracts";
import {
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  Home,
  MapPinCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { ElementType } from "react";
import { Link } from "react-router-dom";

import { useDashboardController } from "../../controllers/dashboard/use-dashboard-controller";
import { DashboardStatsCard } from "../components/dashboard/DashboardStatsCard";
import { DashboardTopBar } from "../components/dashboard/DashboardTopBar";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const metricPresentation: Record<DashboardMetricKey, { label: string; icon: ElementType; route: string }> = {
  UNREAD_NOTIFICATIONS: { label: "Unread notifications", icon: Bell, route: "/notifications" },
  MY_TOTAL_PROPERTIES: { label: "My properties", icon: Building2, route: "/my-properties" },
  MY_ACTIVE_PROPERTIES: { label: "Active properties", icon: Home, route: "/my-properties" },
  MY_ACTIVE_VISITS: { label: "Active visits", icon: MapPinCheck, route: "/my-visits" },
  MY_UPCOMING_VISITS: { label: "Upcoming visits", icon: CalendarClock, route: "/my-visits" },
  MY_ACTIVE_DEALS: { label: "Active Deals", icon: BriefcaseBusiness, route: "/my-deals" },
  PENDING_VERIFICATIONS: {
    label: "Pending verifications",
    icon: ShieldCheck,
    route: "/admin/verification-queue",
  },
  PENDING_PROPERTIES: { label: "Pending property reviews", icon: ClipboardCheck, route: "/admin/apartments" },
  ACTIVE_VISITS: { label: "Active visit operations", icon: Clock3, route: "/admin/visits" },
  AWAITING_PAYMENT_DEALS: { label: "Deals awaiting payment", icon: BriefcaseBusiness, route: "/admin/visits" },
};

const dateFormatter = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short" });

/** Authenticated overview built exclusively from persisted, role-authorized backend data. */
export function OverviewPage() {
  const dashboard = useDashboardController();

  return (
    <div className="flex min-h-full flex-col bg-[#F9F8F6]">
      <DashboardTopBar />
      <main className="w-full p-4 sm:p-6 lg:px-[45px] lg:py-[36px]">
        {dashboard.isLoading ? <LoadingIndicator label="Loading your dashboard…" /> : null}
        {dashboard.isError ? (
          <AsyncError
            title="Dashboard could not be loaded."
            message="Your live account summary is temporarily unavailable. Please try again."
            onRetry={() => void dashboard.refetch()}
          />
        ) : null}
        {dashboard.isSuccess ? (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">
                  {dashboard.data.role.replaceAll("_", " ")}
                </p>
                <h2 className="mt-2 font-serif text-3xl">Live account overview</h2>
              </div>
              <button
                type="button"
                onClick={() => void dashboard.refetch()}
                disabled={dashboard.isFetching}
                className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
              >
                <RefreshCw size={15} aria-hidden="true" /> Refresh
              </button>
            </div>

            <section className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4" aria-label="Live account metrics">
              {dashboard.data.metrics.map((metric) => {
                const presentation = metricPresentation[metric.key];
                return (
                  <Link
                    key={metric.key}
                    to={presentation.route}
                    className="block focus:outline-none focus-visible:ring-2"
                  >
                    <DashboardStatsCard icon={presentation.icon} value={metric.value} label={presentation.label} />
                  </Link>
                );
              })}
            </section>

            <section
              className="border border-[var(--color-border)] bg-white p-6"
              aria-labelledby="recent-activity-heading"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">Persisted events</p>
                  <h2 id="recent-activity-heading" className="mt-1 font-serif text-2xl">
                    Recent activity
                  </h2>
                </div>
                <Link to="/notifications" className="text-sm underline underline-offset-4">
                  View all notifications
                </Link>
              </div>
              {dashboard.data.recentNotifications.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--color-text-subtle)]">
                  No verified account activity has been recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)]">
                  {dashboard.data.recentNotifications.map((notification) => (
                    <li
                      key={notification.id}
                      className="flex flex-col justify-between gap-3 py-5 sm:flex-row sm:items-start"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-medium">{notification.title}</h3>
                          {notification.readAt === null ? (
                            <span className="rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-xs text-white">
                              Unread
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm text-[var(--color-text-subtle)]">{notification.body}</p>
                      </div>
                      <time
                        className="shrink-0 text-xs text-[var(--color-text-subtle)]"
                        dateTime={notification.createdAt}
                      >
                        {dateFormatter.format(new Date(notification.createdAt))}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
