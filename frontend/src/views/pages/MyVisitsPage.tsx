import { CalendarClock, CheckCircle2, ExternalLink, RefreshCw, Send, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { useAuthContext } from "../../app/AuthContext";
import { useMyVisitsController, type VisitRecord } from "../../controllers/visits/use-my-visits-controller";
import {
  useVisitTimeProposalsController,
  type VisitTimeProposalRecord,
} from "../../controllers/visits/use-visit-time-proposals-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

/** Deal states that mean the rent was paid; COMPLETED is what a payment produces, the others are older records. */
const PAID_DEAL_STATUSES: readonly string[] = ["PAYMENT_CONFIRMED", "CONTACT_RELEASED", "COMPLETED"];
const SLOT_MINUTES = 30;
const LEAD_HOURS = 24;
const HORIZON_DAYS = 30;
/** Small buffer so a time that is valid when picked is still valid by the time the server checks it. */
const SUBMIT_MARGIN_MS = 60_000;

/** Participant-scoped visit history for Clients and House Owners. */
export function MyVisitsPage() {
  const { user } = useAuthContext();
  const {
    visits,
    withdraw,
    submitAvailability,
    confirmTime,
    requestBookingIntent,
    withdrawError,
    availabilityError,
    availabilityTarget,
    availabilitySaved,
    confirmTimeError,
    confirmTimeTarget,
    bookingIntentError,
  } = useMyVisitsController();

  /** An action outcome belongs to the card that triggered it; an unknown target applies to every card. */
  const isTarget = (target: string | null | undefined, visitId: string) => target == null || target === visitId;

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Mediated rentals</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">{user?.role === "CLIENT" ? "My visits" : "Property visits"}</h1>
            <p className="mt-3 max-w-2xl text-[var(--color-text-subtle)]">
              {user?.role === "CLIENT"
                ? "Track every request from submission through the official visit outcome. Once the Owner shares available times, confirm the one that suits you to fix the schedule."
                : "Track mediated requests submitted for your properties. Share the times you are available so the Client can confirm one and fix the schedule."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void visits.refetch()}
            disabled={visits.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>

        {visits.isLoading ? <LoadingIndicator label="Loading visit requests…" /> : null}
        {visits.isError ? (
          <div className="mt-10">
            <AsyncError
              title="Visit requests could not be loaded."
              message="Confirm your session is active, then try again."
              onRetry={() => void visits.refetch()}
            />
          </div>
        ) : null}
        {withdrawError ? (
          <p className="mt-6 border border-[var(--color-error)] p-4 text-sm text-[var(--color-error)]" role="alert">
            {withdrawError}
          </p>
        ) : null}
        {bookingIntentError ? (
          <p className="mt-6 border border-[var(--color-error)] p-4 text-sm text-[var(--color-error)]" role="alert">
            {bookingIntentError}
          </p>
        ) : null}
        {visits.isSuccess && visits.data.visits.length === 0 ? (
          <section className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-10 text-center">
            <CalendarClock className="mx-auto text-[var(--color-accent)]" size={30} aria-hidden="true" />
            <h2 className="mt-3 font-serif text-2xl">No visit requests yet.</h2>
            {user?.role === "CLIENT" ? (
              <Link
                to="/properties"
                className="mt-5 inline-flex border border-[var(--color-primary)] px-5 py-2 text-sm"
              >
                Browse available properties
              </Link>
            ) : null}
          </section>
        ) : null}
        {visits.isSuccess && visits.data.visits.length > 0 ? (
          <section className="mt-10 grid items-start gap-5 lg:grid-cols-2" aria-label="Visit requests">
            {visits.data.visits.map((visit) => (
              <VisitCard
                key={visit.id}
                visit={visit}
                role={user?.role ?? null}
                onWithdraw={() => withdraw.mutate(visit.id)}
                withdrawPending={withdraw.isPending}
                onSubmitAvailability={(payload) => submitAvailability.mutate(payload)}
                availabilityPending={submitAvailability.isPending && isTarget(availabilityTarget, visit.id)}
                availabilityError={isTarget(availabilityTarget, visit.id) ? availabilityError : null}
                availabilitySaved={Boolean(availabilitySaved) && availabilityTarget === visit.id}
                onConfirmTime={(scheduledFor) =>
                  confirmTime.mutate({
                    visitId: visit.id,
                    scheduledFor,
                    expectedAvailabilityRevision: visit.availabilityRevision,
                  })
                }
                confirmPending={confirmTime.isPending && isTarget(confirmTimeTarget, visit.id)}
                confirmError={isTarget(confirmTimeTarget, visit.id) ? confirmTimeError : null}
                onRequestBooking={() => requestBookingIntent.mutate(visit.id)}
                bookingIntentPending={requestBookingIntent.isPending}
              />
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}

interface AvailabilityPayload {
  visitId: string;
  timezone: string;
  windows: Array<{ startAt: string; endAt: string }>;
  expectedRevision: number;
}

interface VisitCardProps {
  visit: VisitRecord;
  role: string | null;
  onWithdraw: () => void;
  withdrawPending: boolean;
  onSubmitAvailability: (payload: AvailabilityPayload) => void;
  availabilityPending: boolean;
  availabilityError: string | null;
  availabilitySaved: boolean;
  onConfirmTime: (scheduledFor: string) => void;
  confirmPending: boolean;
  confirmError: string | null;
  onRequestBooking: () => void;
  bookingIntentPending: boolean;
}

function VisitCard({
  visit,
  role,
  onWithdraw,
  withdrawPending,
  onSubmitAvailability,
  availabilityPending,
  availabilityError,
  availabilitySaved,
  onConfirmTime,
  confirmPending,
  confirmError,
  onRequestBooking,
  bookingIntentPending,
}: VisitCardProps) {
  const isPending = visit.status === "PENDING";
  const isOwner = role === "HOUSE_OWNER";
  const isClient = role === "CLIENT";
  // A visit created from a published viewing time already carries the Owner's offer; the Owner cannot edit it.
  const ownerCanEditAvailability = isPending && isOwner && !visit.viewingSlotId;

  return (
    <article className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex bg-[var(--color-bg)] px-3 py-1 text-xs uppercase tracking-[0.12em] text-[var(--color-accent)]">
            {formatStatus(visit.status)}
          </span>
          <h2 className="mt-3 font-serif text-2xl">Property visit</h2>
          <p className="mt-1 text-xs text-[var(--color-text-subtle)]">Reference {visit.id.slice(-8)}</p>
        </div>
        <Link
          to={`/properties/${visit.propertyId}`}
          className="flex items-center gap-2 text-sm text-[var(--color-primary)] underline-offset-4 hover:underline"
        >
          Property <ExternalLink size={14} aria-hidden="true" />
        </Link>
      </div>
      <dl className="mt-6 grid gap-4 border-t border-[var(--color-border)] pt-5 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">Requested</dt>
          <dd className="mt-1">{formatDate(visit.requestedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">Scheduled</dt>
          <dd className="mt-1">{visit.scheduledFor ? formatDate(visit.scheduledFor) : "Awaiting coordination"}</dd>
        </div>
      </dl>

      {visit.status === "DATE_CONFIRMED" ? (
        <p className="mt-4 border-l-2 border-[var(--color-accent)] pl-3 text-sm">
          <CheckCircle2 size={13} className="mr-1 inline" aria-hidden="true" />
          The schedule is fixed. Platform staff will assign a field Agent next.
        </p>
      ) : null}

      {visit.status === "DEAL_SUCCESSFUL" && (isClient || isOwner) ? (
        visit.dealStatus && PAID_DEAL_STATUSES.includes(visit.dealStatus) ? (
          <div className="mt-5 border-l-2 border-[var(--color-accent)] pl-3">
            <p className="flex items-start gap-2 text-sm text-[var(--color-accent)]" role="status">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Deal completed — the rent payment was received and verified.</span>
            </p>
            <Link
              to="/my-deals"
              className="mt-3 inline-flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm"
            >
              View Deal
            </Link>
          </div>
        ) : (
          <div className="mt-5 border-l-2 border-[var(--color-accent)] pl-3">
            <p className="text-sm">
              {isClient
                ? "A rental Deal was created from this visit. Open My Deals to pay the agreed rent, which completes the Deal."
                : "A rental Deal was created from this visit. It completes once the Client pays the agreed rent."}
            </p>
            <Link
              to="/my-deals"
              className="mt-3 inline-flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white"
            >
              {isClient ? "Go to My Deals to pay" : "View Deal"}
            </Link>
          </div>
        )
      ) : null}

      {ownerCanEditAvailability ? (
        <AvailabilitySection
          key={`${visit.id}:${visit.availabilityRevision}:${visit.ownerAvailability?.updatedAt ?? "new"}`}
          visit={visit}
          onSubmit={onSubmitAvailability}
          isPending={availabilityPending}
          error={availabilityError}
          saved={availabilitySaved}
        />
      ) : null}

      {isPending && isOwner && visit.viewingSlotId ? (
        <p className="mt-6 border-t border-[var(--color-border)] pt-5 text-sm text-[var(--color-text-subtle)]">
          The Client chose one of your published viewing times. They will confirm the exact time, then platform staff
          assign a field Agent.
        </p>
      ) : null}

      {isPending && isClient ? (
        <OfferedTimesSection
          key={`${visit.id}:${visit.availabilityRevision}`}
          visit={visit}
          onConfirm={onConfirmTime}
          isPending={confirmPending}
          error={confirmError}
        />
      ) : null}

      {isPending && (isClient || isOwner) ? (
        <NegotiationSection visit={visit} role={isClient ? "CLIENT" : "HOUSE_OWNER"} />
      ) : null}

      {visit.propertyAvailability === "RESERVED" &&
      ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"].includes(visit.status) ? (
        <p className="mt-5 border-l-2 border-[var(--color-accent)] pl-3 text-sm text-[var(--color-text-subtle)]">
          This property is reserved by another active Deal, so this visit cannot advance.
        </p>
      ) : null}
      {isClient && isPending ? (
        <button
          type="button"
          onClick={onWithdraw}
          disabled={withdrawPending}
          className="mt-6 flex items-center gap-2 border border-[var(--color-error)] px-4 py-2 text-sm text-[var(--color-error)] disabled:opacity-50"
        >
          <XCircle size={15} aria-hidden="true" /> Withdraw request
        </button>
      ) : null}
      {isClient && visit.status === "VISITED" ? (
        visit.clientBookingIntentAt ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-[var(--color-accent)]">
            <CheckCircle2 size={15} aria-hidden="true" /> You asked to book this property. Staff will follow up with the
            official outcome.
          </p>
        ) : (
          <button
            type="button"
            onClick={onRequestBooking}
            disabled={bookingIntentPending}
            className="mt-6 flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            <Send size={15} aria-hidden="true" /> Request to book
          </button>
        )
      ) : null}
    </article>
  );
}

interface SlotOption {
  startAt: Date;
  endAt: Date;
}

/** Splits each Owner window into bookable 30-minute slots that still respect the 24-hour notice and horizon. */
function bookableSlots(windows: Array<{ startAt: string; endAt: string }>, now: number): SlotOption[][] {
  const earliest = now + LEAD_HOURS * 3_600_000 + SUBMIT_MARGIN_MS;
  const latest = now + HORIZON_DAYS * 24 * 3_600_000;
  const slotMs = SLOT_MINUTES * 60_000;
  return [...windows]
    .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt))
    .map((window) => {
      const slots: SlotOption[] = [];
      const windowEnd = Date.parse(window.endAt);
      for (let start = Date.parse(window.startAt); start + slotMs <= windowEnd && slots.length < 96; start += slotMs) {
        if (start >= earliest && start + slotMs <= latest) {
          slots.push({ startAt: new Date(start), endAt: new Date(start + slotMs) });
        }
      }
      return slots;
    });
}

interface OfferedTimesSectionProps {
  visit: VisitRecord;
  onConfirm: (scheduledFor: string) => void;
  isPending: boolean;
  error: string | null;
}

/**
 * Client view of the Owner's published availability. Shows no times until the Owner shares some, then lets the
 * Client confirm exactly one 30-minute slot, which fixes the visit schedule.
 */
function OfferedTimesSection({ visit, onConfirm, isPending, error }: OfferedTimesSectionProps) {
  const [now] = useState(() => Date.now());
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [confirming, setConfirming] = useState<string | null>(null);
  const ownerWindows = visit.ownerAvailability?.windows ?? [];
  const slotGroups = bookableSlots(ownerWindows, now);
  const hasBookableSlot = slotGroups.some((group) => group.length > 0);

  return (
    <div className="mt-6 border-t border-[var(--color-border)] pt-5">
      <p className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">
        Owner&apos;s available times
      </p>

      {error ? (
        <p className="mt-3 border border-[var(--color-error)] p-3 text-sm text-[var(--color-error)]" role="alert">
          {error}
        </p>
      ) : null}

      {ownerWindows.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--color-text-subtle)]">
          The Owner has not shared any available viewing times yet. You will be notified as soon as they do — you can
          then confirm one here to fix the schedule.
        </p>
      ) : !hasBookableSlot ? (
        <p className="mt-3 text-sm text-[var(--color-text-subtle)]">
          The times the Owner shared are no longer bookable (visits need at least {LEAD_HOURS} hours&apos; notice).
          Please wait for the Owner to share new times.
        </p>
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-xs text-[var(--color-text-subtle)]">
            Times are shown in your local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Confirming a
            time fixes the visit schedule.
          </p>
          {slotGroups.map((slots, index) => {
            const windowEntry = [...ownerWindows].sort((l, r) => Date.parse(l.startAt) - Date.parse(r.startAt))[index]!;
            if (slots.length === 0) return null;
            const selected = chosen[index] ?? slots[0]!.startAt.toISOString();
            const selectedSlot = slots.find((slot) => slot.startAt.toISOString() === selected) ?? slots[0]!;
            const selectId = `offered-time-${visit.id}-${index}`;
            return (
              <div key={windowEntry.startAt} className="border border-[var(--color-border)] p-4">
                <p className="text-sm font-medium">
                  {formatDate(windowEntry.startAt)} – {formatTime(windowEntry.endAt)}
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor={selectId} className="block text-xs text-[var(--color-text-subtle)]">
                      Start time
                    </label>
                    <select
                      id={selectId}
                      value={selected}
                      onChange={(event) => {
                        setChosen((current) => ({ ...current, [index]: event.target.value }));
                        setConfirming(null);
                      }}
                      className="mt-1 border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1.5 text-sm"
                    >
                      {slots.map((slot) => (
                        <option key={slot.startAt.toISOString()} value={slot.startAt.toISOString()}>
                          {formatTime(slot.startAt.toISOString())} – {formatTime(slot.endAt.toISOString())}
                        </option>
                      ))}
                    </select>
                  </div>
                  {confirming === selectedSlot.startAt.toISOString() ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>Fix the schedule for {formatDate(selectedSlot.startAt.toISOString())}?</span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onConfirm(selectedSlot.startAt.toISOString())}
                        className="flex items-center gap-2 bg-[var(--color-primary)] px-3 py-1.5 text-sm text-white disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} aria-hidden="true" /> {isPending ? "Confirming…" : "Yes, fix schedule"}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setConfirming(null)}
                        className="border border-[var(--color-border)] px-3 py-1.5 text-sm disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming(selectedSlot.startAt.toISOString())}
                      className="flex items-center gap-2 bg-[var(--color-primary)] px-3 py-1.5 text-sm text-white"
                    >
                      <CheckCircle2 size={14} aria-hidden="true" /> Confirm this time
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AvailabilitySectionProps {
  visit: VisitRecord;
  onSubmit: (payload: AvailabilityPayload) => void;
  isPending: boolean;
  error: string | null;
  saved: boolean;
}

/** The scheduling limits the server enforces, recomputed from the current clock every time they are needed. */
function availabilityBounds(now = Date.now()) {
  return {
    minimum: new Date(now + LEAD_HOURS * 3_600_000 + SUBMIT_MARGIN_MS),
    maximum: new Date(now + HORIZON_DAYS * 24 * 3_600_000),
  };
}

function defaultWindows() {
  const toLocal = (offsetHours: number) => {
    const date = new Date(Date.now() + offsetHours * 3_600_000);
    date.setMinutes(0, 0, 0);
    return toLocalDateTimeValue(date);
  };
  return [
    { start: toLocal(26), end: toLocal(28) },
    { start: toLocal(50), end: toLocal(52) },
  ];
}

/** Owner form for publishing the times a Client may choose from on a PENDING visit. */
function AvailabilitySection({ visit, onSubmit, isPending, error, saved }: AvailabilitySectionProps) {
  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const myAvailability = visit.ownerAvailability;
  const [validationError, setValidationError] = useState<string | null>(null);
  const bounds = availabilityBounds();

  const [windows, setWindows] = useState(() =>
    myAvailability
      ? myAvailability.windows.map((window) => ({
          start: toLocalDateTimeValue(new Date(window.startAt)),
          end: toLocalDateTimeValue(new Date(window.endAt)),
        }))
      : defaultWindows(),
  );

  const addWindow = () => {
    if (windows.length < 5) {
      const last = windows.at(-1);
      const nextStart = last ? new Date(last.end).getTime() + 3_600_000 : Date.now() + 26 * 3_600_000;
      setWindows((prev) => [
        ...prev,
        {
          start: toLocalDateTimeValue(new Date(nextStart)),
          end: toLocalDateTimeValue(new Date(nextStart + 2 * 3_600_000)),
        },
      ]);
    }
  };

  const removeWindow = (index: number) => {
    setWindows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = () => {
    // Validate against the clock at the moment of submission — a form left open must not use stale limits.
    const { minimum, maximum } = availabilityBounds();
    const parsedWindows = windows.map((window) => ({ start: new Date(window.start), end: new Date(window.end) }));
    if (parsedWindows.some((window) => Number.isNaN(window.start.getTime()) || Number.isNaN(window.end.getTime()))) {
      setValidationError("Enter a start and end time for every window.");
      return;
    }
    const tooShort = parsedWindows.findIndex(
      (window) => window.end.getTime() - window.start.getTime() < SLOT_MINUTES * 60 * 1000,
    );
    if (tooShort >= 0) {
      setValidationError(`Window ${tooShort + 1} must last at least ${SLOT_MINUTES} minutes and end after it starts.`);
      return;
    }
    const tooSoon = parsedWindows.findIndex((window) => window.start < minimum);
    if (tooSoon >= 0) {
      setValidationError(
        `Window ${tooSoon + 1} must start at least ${LEAD_HOURS} hours from now (after ${formatDate(minimum.toISOString())}).`,
      );
      return;
    }
    const tooLate = parsedWindows.findIndex((window) => window.end > maximum);
    if (tooLate >= 0) {
      setValidationError(`Window ${tooLate + 1} must end within ${HORIZON_DAYS} days from now.`);
      return;
    }
    const ordered = [...parsedWindows].sort((left, right) => left.start.getTime() - right.start.getTime());
    if (ordered.some((window, index) => index > 0 && window.start < ordered[index - 1]!.end)) {
      setValidationError("Availability windows must not overlap.");
      return;
    }
    setValidationError(null);
    onSubmit({
      visitId: visit.id,
      timezone: browserTimezone,
      windows: parsedWindows.map((window) => ({
        startAt: window.start.toISOString(),
        endAt: window.end.toISOString(),
      })),
      expectedRevision: visit.availabilityRevision,
    });
  };

  return (
    <div className="mt-6 border-t border-[var(--color-border)] pt-5">
      <div className="mb-3 flex items-center justify-between gap-4">
        <p className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">
          Your availability
        </p>
        {myAvailability ? (
          <span className="text-xs text-[var(--color-accent)]">
            {myAvailability.windows.length} window{myAvailability.windows.length === 1 ? "" : "s"} shared
          </span>
        ) : (
          <span className="text-xs text-[var(--color-text-subtle)]">Not yet shared</span>
        )}
      </div>

      <p className="mb-3 text-xs text-[var(--color-text-subtle)]">
        {myAvailability
          ? "The Client can now confirm one of these times to fix the schedule. Update them here if your plans change."
          : "Share at least two time windows. The Client will confirm one of them to fix the schedule."}
      </p>

      <fieldset className="space-y-3" aria-label="Availability windows">
        <legend className="sr-only">Your available time windows (min 2, max 5)</legend>
        {windows.map((win, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor={`avail-start-${visit.id}-${i}`} className="sr-only">
              Window {i + 1} start
            </label>
            <input
              id={`avail-start-${visit.id}-${i}`}
              type="datetime-local"
              min={toLocalDateTimeValue(bounds.minimum)}
              max={toLocalDateTimeValue(bounds.maximum)}
              value={win.start}
              onChange={(e) =>
                setWindows((prev) => prev.map((w, j) => (j === i ? { ...w, start: e.target.value } : w)))
              }
              className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
            />
            <span aria-hidden="true">–</span>
            <label htmlFor={`avail-end-${visit.id}-${i}`} className="sr-only">
              Window {i + 1} end
            </label>
            <input
              id={`avail-end-${visit.id}-${i}`}
              type="datetime-local"
              min={toLocalDateTimeValue(bounds.minimum)}
              max={toLocalDateTimeValue(bounds.maximum)}
              value={win.end}
              onChange={(e) => setWindows((prev) => prev.map((w, j) => (j === i ? { ...w, end: e.target.value } : w)))}
              className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
            />
            {windows.length > 2 ? (
              <button
                type="button"
                onClick={() => removeWindow(i)}
                className="text-xs text-[var(--color-text-subtle)] underline underline-offset-2"
                aria-label={`Remove window ${i + 1}`}
              >
                Remove
              </button>
            ) : null}
          </div>
        ))}
      </fieldset>
      <p className="mt-2 text-xs text-[var(--color-text-subtle)]">
        Timezone: {browserTimezone}. All times are in your local timezone. Minimum {SLOT_MINUTES} minutes per window,{" "}
        {LEAD_HOURS}-hour advance notice required.
      </p>
      {validationError ? (
        <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
          {validationError}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
          {error}
        </p>
      ) : null}
      {saved && !error && !validationError ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-[var(--color-accent)]" role="status">
          <CheckCircle2 size={14} aria-hidden="true" /> Availability saved. The Client has been notified.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-3">
        {windows.length < 5 ? (
          <button type="button" onClick={addWindow} className="border border-[var(--color-border)] px-3 py-1.5 text-xs">
            + Add window
          </button>
        ) : null}
        <button
          type="button"
          id={`submit-availability-${visit.id}`}
          onClick={handleSubmit}
          disabled={isPending || windows.length < 2}
          className="flex items-center gap-2 bg-[var(--color-primary)] px-4 py-1.5 text-sm text-white disabled:opacity-50"
        >
          <Send size={13} aria-hidden="true" />
          {isPending ? "Saving…" : myAvailability ? "Update availability" : "Submit availability"}
        </button>
      </div>
    </div>
  );
}

interface NegotiationSectionProps {
  visit: VisitRecord;
  role: "CLIENT" | "HOUSE_OWNER";
}

/**
 * Alternate-time negotiation. Only the Client can ask for another time; the Owner shares times through
 * availability and can only respond to a pending Client proposal (accept or reject).
 */
function NegotiationSection({ visit, role }: NegotiationSectionProps) {
  const isClient = role === "CLIENT";
  const { proposals, propose, respond, proposeError, respondError } = useVisitTimeProposalsController(visit.id, true);
  const [showProposeForm, setShowProposeForm] = useState(false);
  const [proposeStart, setProposeStart] = useState(() => toLocalDateTimeValue(new Date(Date.now() + 48 * 3_600_000)));
  const [proposeEnd, setProposeEnd] = useState(() => toLocalDateTimeValue(new Date(Date.now() + 48.5 * 3_600_000)));
  const [respondReason, setRespondReason] = useState<Record<string, string>>({});
  const [counterOpenFor, setCounterOpenFor] = useState<string | null>(null);
  const [counterStart, setCounterStart] = useState(() => toLocalDateTimeValue(new Date(Date.now() + 48 * 3_600_000)));
  const [counterEnd, setCounterEnd] = useState(() => toLocalDateTimeValue(new Date(Date.now() + 48.5 * 3_600_000)));

  if (!proposals.isSuccess) {
    return proposals.isLoading && isClient ? (
      <p className="mt-4 text-xs text-[var(--color-text-subtle)]">Loading alternate-time history…</p>
    ) : null;
  }

  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const history = proposals.data.proposals;
  const pending = history.find((entry) => entry.status === "PENDING") ?? null;
  const iProposedPending = pending?.proposedByRole === role;

  // The Owner never initiates a time request; with nothing to answer there is nothing to show.
  if (!isClient && !(pending && !iProposedPending)) return null;

  return (
    <div className="mt-6 border-t border-[var(--color-border)] pt-5">
      <p className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">
        {isClient ? "Request another time" : "Client's proposed time"}
      </p>

      {proposeError ? (
        <p className="mt-2 text-sm text-[var(--color-error)]" role="alert">
          {proposeError}
        </p>
      ) : null}
      {respondError ? (
        <p className="mt-2 text-sm text-[var(--color-error)]" role="alert">
          {respondError}
        </p>
      ) : null}

      {pending && !iProposedPending ? (
        <div className="mt-3 border-l-2 border-[var(--color-accent)] pl-3">
          <p className="text-sm">
            {isClient ? "The Owner" : "The Client"} proposed {formatDate(pending.startAt)} ({pending.timezone}
            ).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                respond.mutate({
                  visitId: visit.id,
                  proposalId: pending.id,
                  action: "ACCEPT",
                  expectedProposalRevision: pending.revision,
                  expectedVisitRevision: visit.availabilityRevision,
                })
              }
              disabled={respond.isPending}
              className="bg-[var(--color-primary)] px-3 py-1.5 text-xs text-white disabled:opacity-50"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => {
                const reason = (respondReason[pending.id] ?? "").trim();
                if (reason.length < 10) return;
                respond.mutate({
                  visitId: visit.id,
                  proposalId: pending.id,
                  action: "REJECT",
                  reason,
                  expectedProposalRevision: pending.revision,
                  expectedVisitRevision: visit.availabilityRevision,
                });
              }}
              disabled={respond.isPending}
              className="border border-[var(--color-error)] px-3 py-1.5 text-xs text-[var(--color-error)] disabled:opacity-50"
            >
              Reject
            </button>
            {isClient ? (
              <button
                type="button"
                onClick={() => setCounterOpenFor(counterOpenFor === pending.id ? null : pending.id)}
                className="border border-[var(--color-border)] px-3 py-1.5 text-xs"
              >
                Propose different time
              </button>
            ) : null}
          </div>
          <label htmlFor={`reject-reason-${pending.id}`} className="sr-only">
            {isClient ? "Reason for rejecting or countering" : "Reason for rejecting"}
          </label>
          <textarea
            id={`reject-reason-${pending.id}`}
            value={respondReason[pending.id] ?? ""}
            onChange={(event) => setRespondReason((prev) => ({ ...prev, [pending.id]: event.target.value }))}
            placeholder={
              isClient
                ? "Reason (10–500 characters), required to reject or counter"
                : "Reason (10–500 characters), required to reject"
            }
            className="mt-3 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-2 text-xs"
            rows={2}
          />
          {isClient && counterOpenFor === pending.id ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <input
                type="datetime-local"
                value={counterStart}
                onChange={(event) => setCounterStart(event.target.value)}
                className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
                aria-label="Counter-proposal start"
              />
              <span aria-hidden="true">–</span>
              <input
                type="datetime-local"
                value={counterEnd}
                onChange={(event) => setCounterEnd(event.target.value)}
                className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
                aria-label="Counter-proposal end"
              />
              <button
                type="button"
                onClick={() => {
                  const reason = (respondReason[pending.id] ?? "").trim();
                  if (reason.length < 10) return;
                  respond.mutate({
                    visitId: visit.id,
                    proposalId: pending.id,
                    action: "COUNTER",
                    reason,
                    proposal: {
                      startAt: new Date(counterStart).toISOString(),
                      endAt: new Date(counterEnd).toISOString(),
                      timezone: browserTimezone,
                    },
                    expectedProposalRevision: pending.revision,
                    expectedVisitRevision: visit.availabilityRevision,
                  });
                }}
                disabled={respond.isPending}
                className="bg-[var(--color-primary)] px-3 py-1.5 text-xs text-white disabled:opacity-50"
              >
                Send counter-proposal
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {pending && iProposedPending ? (
        <p className="mt-3 text-sm text-[var(--color-text-subtle)]">
          Waiting for the Owner to respond to your proposal for {formatDate(pending.startAt)}.
        </p>
      ) : null}

      {isClient && !pending ? (
        showProposeForm ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <input
              type="datetime-local"
              value={proposeStart}
              onChange={(event) => setProposeStart(event.target.value)}
              className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
              aria-label="Proposed start"
            />
            <span aria-hidden="true">–</span>
            <input
              type="datetime-local"
              value={proposeEnd}
              onChange={(event) => setProposeEnd(event.target.value)}
              className="border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm"
              aria-label="Proposed end"
            />
            <button
              type="button"
              onClick={() =>
                propose.mutate({
                  visitId: visit.id,
                  startAt: new Date(proposeStart).toISOString(),
                  endAt: new Date(proposeEnd).toISOString(),
                  timezone: browserTimezone,
                  expectedVisitRevision: visit.availabilityRevision,
                })
              }
              disabled={propose.isPending}
              className="flex items-center gap-2 bg-[var(--color-primary)] px-3 py-1.5 text-xs text-white disabled:opacity-50"
            >
              <Send size={12} aria-hidden="true" /> Send proposal
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowProposeForm(true)}
            className="mt-3 border border-[var(--color-border)] px-3 py-1.5 text-xs"
          >
            Propose an alternate time
          </button>
        )
      ) : null}

      {isClient && history.length > 0 ? (
        <ul className="mt-4 space-y-1 text-xs text-[var(--color-text-subtle)]" aria-label="Negotiation history">
          {history.map((entry) => (
            <li key={entry.id}>{formatNegotiationEntry(entry)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function formatNegotiationEntry(entry: VisitTimeProposalRecord) {
  const proposer = entry.proposedByRole === "CLIENT" ? "Client" : "Owner";
  return `${proposer} proposed ${formatDate(entry.startAt)} — ${formatStatus(entry.status)}`;
}

function formatStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase();
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-BD", { timeStyle: "short" }).format(new Date(value));
}

function toLocalDateTimeValue(date: Date) {
  const localTime = date.getTime() - date.getTimezoneOffset() * 60_000;
  return new Date(localTime).toISOString().slice(0, 16);
}
