import { VISIT_STATUSES, type AdminPermission, type VisitStatus } from "@rental/contracts";
import { CalendarCheck, CheckCircle2, Clock, RefreshCw, UserRoundCheck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import {
  type StaffVisitAction,
  type StaffVisitRecord,
  useStaffVisitsController,
} from "../../controllers/visits/use-staff-visits-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

/** Permission-scoped staff workspace for the canonical mediated visit state machine. */
export function StaffVisitsPage() {
  const controller = useStaffVisitsController();
  const selectedVisit = controller.visits.data?.visits.find((visit) => visit.id === controller.selectedVisitId) ?? null;

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Staff operations</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">Visit operations</h1>
            <p className="mt-3 max-w-2xl text-[var(--color-text-subtle)]">
              Advance requests only through your currently granted capability. Every mutation is validated and audited
              by the backend.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void controller.visits.refetch()}
            disabled={controller.visits.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>

        <label className="mt-8 block max-w-xs text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">
          Filter by status
          <select
            value={controller.status ?? ""}
            onChange={(event) => controller.setStatus((event.target.value || undefined) as VisitStatus | undefined)}
            className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm normal-case tracking-normal"
          >
            <option value="">All visit states</option>
            {VISIT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {formatStatus(status)}
              </option>
            ))}
          </select>
        </label>

        {controller.visits.isLoading ? <LoadingIndicator label="Loading the visit queue…" /> : null}
        {controller.visits.isError ? (
          <div className="mt-10">
            <AsyncError
              title="The visit queue could not be loaded."
              message="Confirm this account has a visit operations permission, then try again."
              onRetry={() => void controller.visits.refetch()}
            />
          </div>
        ) : null}
        {controller.visits.isSuccess && controller.visits.data.visits.length === 0 ? (
          <section className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-10 text-center">
            <CheckCircle2 className="mx-auto text-[var(--color-accent)]" size={30} aria-hidden="true" />
            <h2 className="mt-3 font-serif text-2xl">No visits match this queue.</h2>
          </section>
        ) : null}

        {controller.visits.isSuccess && controller.visits.data.visits.length > 0 ? (
          <div className="mt-10 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_420px]">
            <section className="space-y-4" aria-label="Visit operations queue">
              {controller.visits.data.visits.map((visit) => (
                <VisitOperationCard
                  key={visit.id}
                  visit={visit}
                  permissions={controller.user?.permissions ?? []}
                  isSuperAdmin={controller.user?.role === "SUPER_ADMIN"}
                  onAction={controller.openAction}
                  actionFeedback={controller.selectedVisitId === visit.id ? controller.validationError : null}
                  failedAction={controller.selectedVisitId === visit.id ? controller.action : null}
                />
              ))}
            </section>
            <ActionPanel controller={controller} visit={selectedVisit} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function VisitOperationCard({
  visit,
  permissions,
  isSuperAdmin,
  onAction,
  actionFeedback,
  failedAction,
}: {
  visit: StaffVisitRecord;
  permissions: AdminPermission[];
  isSuperAdmin: boolean;
  onAction: (visitId: string, action: StaffVisitAction) => void;
  actionFeedback: string | null;
  failedAction: StaffVisitAction | null;
}) {
  const hasPermission = (permission: AdminPermission) => isSuperAdmin || permissions.includes(permission);
  const isReservationBlocked =
    visit.propertyAvailability === "RESERVED" &&
    ["PENDING", "DATE_CONFIRMED", "AGENT_ASSIGNED", "VISITED"].includes(visit.status);
  const hasGrantedAction =
    !isReservationBlocked &&
    ((visit.status === "PENDING" && visit.availabilityCandidates.length > 0 && hasPermission("VISIT_COORDINATION")) ||
      (visit.status === "DATE_CONFIRMED" && hasPermission("AGENT_ASSIGNMENT")) ||
      (visit.status === "AGENT_ASSIGNED" && hasPermission("AGENT_ASSIGNMENT")) ||
      (visit.status === "AGENT_ASSIGNED" && hasPermission("VISIT_COORDINATION")) ||
      (visit.status === "VISITED" && hasPermission("DEAL_FINALIZATION")));

  return (
    <article className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-[0.12em] text-[var(--color-accent)]">
            {formatStatus(visit.status)}
          </span>
          <h2 className="mt-2 font-serif text-2xl">Visit {visit.id.slice(-8)}</h2>
          <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
            Requested {new Date(visit.requestedAt).toLocaleString()}
          </p>
        </div>
        <Link to={`/properties/${visit.propertyId}`} className="text-sm underline underline-offset-4">
          Open property
        </Link>
      </div>
      {visit.scheduledFor ? (
        <p className="mt-4 text-sm">Scheduled {new Date(visit.scheduledFor).toLocaleString()}</p>
      ) : null}
      {actionFeedback && failedAction ? (
        <div
          className="mt-4 border border-[var(--color-error)] bg-[var(--color-error-bg)] p-3 text-sm text-[var(--color-error)]"
          role="alert"
        >
          <p className="font-medium">{actionLabel(failedAction)} was not completed.</p>
          <p className="mt-1">{actionFeedback}</p>
        </div>
      ) : null}
      {visit.status === "PENDING" ? (
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <p className={visit.clientAvailability ? "text-[var(--color-accent)]" : "text-[var(--color-text-subtle)]"}>
            Client:{" "}
            {visit.clientAvailability
              ? `${visit.clientAvailability.windows.length} window${visit.clientAvailability.windows.length === 1 ? "" : "s"} · ${visit.clientAvailability.timezone}`
              : "not submitted"}
          </p>
          <p className={visit.ownerAvailability ? "text-[var(--color-accent)]" : "text-[var(--color-text-subtle)]"}>
            Owner:{" "}
            {visit.ownerAvailability
              ? `${visit.ownerAvailability.windows.length} window${visit.ownerAvailability.windows.length === 1 ? "" : "s"} · ${visit.ownerAvailability.timezone}`
              : "not submitted"}
          </p>
          {visit.availabilityCandidates.length > 0 ? (
            <p className="col-span-full flex items-center gap-1 text-[var(--color-accent)]">
              <Clock size={13} aria-hidden="true" />
              {visit.availabilityCandidates.length} mutual slot{visit.availabilityCandidates.length === 1 ? "" : "s"}{" "}
              available
              {visit.availabilityCandidateMeta.truncated ? " (truncated)" : ""}
            </p>
          ) : null}
        </div>
      ) : null}
      {visit.status === "VISITED" && visit.clientBookingIntentAt ? (
        <p className="mt-4 flex items-center gap-1 text-sm text-[var(--color-accent)]">
          <Clock size={13} aria-hidden="true" />
          Client requested to book this property.
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-3 border-t border-[var(--color-border)] pt-5">
        {!isReservationBlocked &&
        visit.status === "PENDING" &&
        visit.availabilityCandidates.length > 0 &&
        hasPermission("VISIT_COORDINATION") ? (
          <ActionButton label="Confirm date" onClick={() => onAction(visit.id, "CONFIRM_DATE")} />
        ) : null}
        {!isReservationBlocked && visit.status === "DATE_CONFIRMED" && hasPermission("AGENT_ASSIGNMENT") ? (
          <ActionButton label="Assign Agent" onClick={() => onAction(visit.id, "ASSIGN_AGENT")} />
        ) : null}
        {!isReservationBlocked && visit.status === "AGENT_ASSIGNED" && hasPermission("VISIT_COORDINATION") ? (
          <ActionButton label="Mark visited" onClick={() => onAction(visit.id, "MARK_VISITED")} />
        ) : null}
        {!isReservationBlocked && visit.status === "AGENT_ASSIGNED" && hasPermission("AGENT_ASSIGNMENT") ? (
          <ActionButton label="Reassign Agent" onClick={() => onAction(visit.id, "REASSIGN_AGENT")} />
        ) : null}
        {!isReservationBlocked && visit.status === "VISITED" && hasPermission("DEAL_FINALIZATION") ? (
          <>
            <ActionButton label="Successful Deal" onClick={() => onAction(visit.id, "DEAL_SUCCESSFUL")} />
            <ActionButton label="Failed outcome" onClick={() => onAction(visit.id, "DEAL_FAILED")} danger />
          </>
        ) : null}
        {!hasGrantedAction ? (
          <span className="text-sm text-[var(--color-text-subtle)]">
            {isReservationBlocked
              ? "Property reserved by another Deal. This request cannot advance."
              : visit.status === "PENDING" && !visit.clientAvailability
                ? "Waiting for the Client to submit availability."
                : visit.status === "PENDING" && !visit.ownerAvailability
                  ? "Waiting for the Owner to submit availability."
                  : visit.status === "PENDING" && visit.availabilityCandidates.length === 0
                    ? "The submitted windows do not overlap. Participants must update their availability."
                    : availableActions(visit.status).length === 0
                      ? "No further operational action."
                      : "Another staff capability is required for the next action."}
          </span>
        ) : null}
      </div>
    </article>
  );
}

function ActionButton({ label, onClick, danger = false }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        danger
          ? "border border-[var(--color-error)] px-4 py-2 text-sm text-[var(--color-error)]"
          : "bg-[var(--color-primary)] px-4 py-2 text-sm text-white"
      }
    >
      {label}
    </button>
  );
}

function ActionPanel({
  controller,
  visit,
}: {
  controller: ReturnType<typeof useStaffVisitsController>;
  visit: StaffVisitRecord | null;
}) {
  return (
    <aside className="h-fit border border-[var(--color-border)] bg-[var(--color-surface)] p-6 xl:sticky xl:top-8">
      {!controller.action || !visit ? (
        <div className="text-center text-sm text-[var(--color-text-subtle)]">
          <CalendarCheck className="mx-auto mb-3 text-[var(--color-accent)]" aria-hidden="true" />
          Select an available action from the queue.
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            controller.transition.mutate();
          }}
        >
          <p className="text-xs uppercase tracking-[0.12em] text-[var(--color-accent)]">Authorized transition</p>
          <h2 className="mt-2 font-serif text-2xl">{actionLabel(controller.action)}</h2>
          <p className="mt-2 text-xs text-[var(--color-text-subtle)]">Visit reference {visit.id.slice(-8)}</p>

          {controller.action === "CONFIRM_DATE" ? (
            <>
              {visit.availabilityCandidates.length > 0 ? (
                <div className="mt-5">
                  <p className="text-xs uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">
                    Mutual time slots
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-text-subtle)]">
                    Select a mutually agreed slot. Times are shown in {resolvedTimezone()} and only these exact instants
                    are accepted.
                  </p>
                  <div className="mt-3 flex max-h-48 flex-col gap-2 overflow-y-auto">
                    {visit.availabilityCandidates.map((candidate) => {
                      const localStart = new Date(candidate.startAt).toLocaleString();
                      const localEnd = new Date(candidate.endAt).toLocaleTimeString();
                      const isSelected = controller.scheduledFor === candidate.startAt;
                      return (
                        <button
                          key={candidate.startAt}
                          type="button"
                          onClick={() => controller.setScheduledFor(candidate.startAt)}
                          aria-pressed={isSelected}
                          className={`border px-3 py-2 text-left text-sm transition ${
                            isSelected
                              ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10"
                              : "border-[var(--color-border)] hover:bg-[var(--color-bg)]"
                          }`}
                        >
                          {localStart} – {localEnd}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-sm text-[var(--color-text-subtle)]">
                  Both participants must submit availability before confirmation.
                </p>
              )}
            </>
          ) : null}
          {controller.action === "ASSIGN_AGENT" || controller.action === "REASSIGN_AGENT" ? (
            <Field label="Available Agent">
              {controller.agents.isLoading ? <span>Loading available Agents…</span> : null}
              {controller.agents.isError ? (
                <span className="text-[var(--color-error)]">The Agent pool could not be loaded.</span>
              ) : null}
              <select
                value={controller.agentProfileId}
                onChange={(event) => controller.setAgentProfileId(event.target.value)}
                disabled={!controller.agents.isSuccess || controller.agents.data.agents.length === 0}
                className="w-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2"
              >
                <option value="">Choose an Agent</option>
                {(controller.agents.data?.agents ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.displayName} · {agent.employeeCode}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {controller.action === "DEAL_SUCCESSFUL" ? (
            <Field label="Agreed rent (BDT)">
              <input
                inputMode="decimal"
                value={controller.agreedRent}
                onChange={(event) => controller.setAgreedRent(event.target.value)}
                aria-describedby="agreed-rent-help"
                className="w-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2"
              />
              <span id="agreed-rent-help" className="mt-2 block text-xs text-[var(--color-text-subtle)]">
                The Client pays this full amount in one payment. The platform commission is deducted from it and the
                rest goes to the Owner. The Deal completes when the payment is verified.
              </span>
            </Field>
          ) : null}
          <Field label="Audit reason">
            <textarea
              value={controller.reason}
              onChange={(event) => controller.setReason(event.target.value)}
              maxLength={500}
              className="min-h-24 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
            />
          </Field>
          {controller.validationError ? (
            <p className="mt-4 text-sm text-[var(--color-error)]">{controller.validationError}</p>
          ) : null}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button type="button" onClick={controller.closeAction} className="border border-[var(--color-border)] py-3">
              Cancel
            </button>
            <button
              type="submit"
              disabled={controller.transition.isPending}
              className="flex items-center justify-center gap-2 bg-[var(--color-primary)] py-3 text-white disabled:opacity-50"
            >
              {controller.action === "DEAL_FAILED" ? <XCircle size={16} /> : <UserRoundCheck size={16} />}
              {controller.transition.isPending ? "Saving…" : "Confirm"}
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mt-5 block text-xs uppercase tracking-[0.1em] text-[var(--color-text-subtle)]">
      {label}
      <span className="mt-2 block text-sm normal-case tracking-normal text-[var(--color-text)]">{children}</span>
    </label>
  );
}

function resolvedTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "the browser timezone";
}

function availableActions(status: VisitStatus): StaffVisitAction[] {
  if (status === "PENDING") return ["CONFIRM_DATE"];
  if (status === "DATE_CONFIRMED") return ["ASSIGN_AGENT"];
  if (status === "AGENT_ASSIGNED") return ["REASSIGN_AGENT", "MARK_VISITED"];
  if (status === "VISITED") return ["DEAL_SUCCESSFUL", "DEAL_FAILED"];
  return [];
}

function actionLabel(action: StaffVisitAction) {
  const labels: Record<StaffVisitAction, string> = {
    CONFIRM_DATE: "Confirm visit date",
    ASSIGN_AGENT: "Assign field Agent",
    REASSIGN_AGENT: "Reassign field Agent",
    MARK_VISITED: "Confirm attendance",
    DEAL_SUCCESSFUL: "Create successful Deal",
    DEAL_FAILED: "Record failed outcome",
  };
  return labels[action];
}

function formatStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase();
}
