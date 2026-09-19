import { Bell, Check, ExternalLink, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";

import { useNotificationsController } from "../../controllers/notifications/use-notifications-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const dateFormatter = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short" });

/** Recipient-scoped activity feed for persisted account and rental events. */
export function NotificationsPage() {
  const { notifications, readNotification } = useNotificationsController();

  return (
    <main className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Account activity</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">Notifications</h1>
            <p className="mt-3 text-[var(--color-text-subtle)]" aria-live="polite">
              {notifications.isSuccess
                ? `${notifications.data.unreadCount} unread notification${notifications.data.unreadCount === 1 ? "" : "s"}`
                : "Updates about your verified rental activity."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void notifications.refetch()}
            disabled={notifications.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>

        {notifications.isLoading ? <LoadingIndicator label="Loading notifications…" /> : null}
        {notifications.isError ? (
          <div className="mt-10">
            <AsyncError
              title="Notifications could not be loaded."
              message="Confirm your session is active, then try again."
              onRetry={() => void notifications.refetch()}
            />
          </div>
        ) : null}
        {notifications.isSuccess && notifications.data.notifications.length === 0 ? (
          <section className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-10 text-center">
            <Bell className="mx-auto text-[var(--color-accent)]" size={30} aria-hidden="true" />
            <h2 className="mt-3 font-serif text-2xl">No notifications yet.</h2>
            <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
              Verified visit and rental updates will appear here.
            </p>
          </section>
        ) : null}
        {notifications.isSuccess && notifications.data.notifications.length > 0 ? (
          <section className="mt-10 space-y-4" aria-label="Account notifications">
            {notifications.data.notifications.map((notification) => {
              const isUnread = notification.readAt === null;
              const isReading = readNotification.isPending && readNotification.variables === notification.id;

              return (
                <article
                  key={notification.id}
                  className={`border bg-[var(--color-surface)] p-6 ${
                    isUnread ? "border-[var(--color-accent)]" : "border-[var(--color-border)]"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs uppercase tracking-[0.12em] text-[var(--color-accent)]">
                          {notification.type}
                        </span>
                        {isUnread ? (
                          <span className="rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-xs text-white">
                            Unread
                          </span>
                        ) : null}
                      </div>
                      <h2 className="mt-2 font-serif text-2xl">{notification.title}</h2>
                      <p className="mt-2 leading-6 text-[var(--color-text-subtle)]">{notification.body}</p>
                      <time
                        className="mt-3 block text-xs text-[var(--color-text-subtle)]"
                        dateTime={notification.createdAt}
                      >
                        {dateFormatter.format(new Date(notification.createdAt))}
                      </time>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-3">
                      {notification.route ? (
                        <Link
                          to={notification.route}
                          className="inline-flex items-center gap-2 border border-[var(--color-primary)] px-3 py-2 text-sm"
                        >
                          View <ExternalLink size={14} aria-hidden="true" />
                        </Link>
                      ) : null}
                      {isUnread ? (
                        <button
                          type="button"
                          disabled={readNotification.isPending}
                          onClick={() => readNotification.mutate(notification.id)}
                          className="inline-flex items-center gap-2 bg-[var(--color-primary)] px-3 py-2 text-sm text-white disabled:opacity-50"
                          aria-label={`Mark ${notification.title} as read`}
                        >
                          <Check size={14} aria-hidden="true" /> {isReading ? "Marking…" : "Mark read"}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-2 text-sm text-[var(--color-text-subtle)]">
                          <Check size={14} aria-hidden="true" /> Read
                        </span>
                      )}
                    </div>
                  </div>
                  {readNotification.isError && readNotification.variables === notification.id ? (
                    <p className="mt-4 text-sm text-[var(--color-error)]" role="alert">
                      Read status could not be updated. Please try again.
                    </p>
                  ) : null}
                </article>
              );
            })}
          </section>
        ) : null}
      </div>
    </main>
  );
}
