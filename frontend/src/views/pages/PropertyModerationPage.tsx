import { AlertTriangle, Archive, CheckCircle2, RefreshCw, RotateCcw, ShieldAlert } from "lucide-react";

import {
  type PropertyReviewQueueItem,
  usePropertyModerationController,
} from "../../controllers/properties/use-property-moderation-controller";
import { formatRent } from "../../shared/rent-formatter";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

/** Fraud-moderation workspace with role-separated flag and final-resolution controls. */
export function PropertyModerationPage() {
  const controller = usePropertyModerationController();
  const busy = controller.flagMutation.isPending || controller.resolutionMutation.isPending;

  return (
    <main className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Trust and safety</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">Property safety moderation</h1>
            <p className="mt-3 max-w-3xl text-[var(--color-text-subtle)]">
              Fraud flags hide active listings immediately. Only the Super Admin can restore or archive a flagged
              listing, and every decision is audited.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void controller.inventory.refetch();
              if (controller.isSuperAdmin) void controller.flaggedQueue.refetch();
            }}
            disabled={controller.inventory.isFetching || controller.flaggedQueue.isFetching}
            className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-4 text-sm disabled:opacity-50"
          >
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
        </div>

        {controller.actionError ? (
          <div className="mt-6 border border-[var(--color-error)] p-4 text-sm text-[var(--color-error)]" role="alert">
            <p>{controller.actionError}</p>
          </div>
        ) : null}
        {controller.successMessage ? (
          <p
            className="mt-6 border border-[var(--color-success)] p-4 text-sm text-[var(--color-success)]"
            role="status"
          >
            {controller.successMessage}
          </p>
        ) : null}

        <div className={`mt-8 grid gap-8 ${controller.isSuperAdmin ? "xl:grid-cols-2" : ""}`}>
          <ModerationSection
            title="Active property inventory"
            description="Select an active public listing only when there is a specific safety concern."
            query={controller.inventory}
            empty="No active listings are available for moderation."
          >
            {controller.inventory.data?.properties.map((property) => (
              <PropertySummary
                key={property.id}
                property={property}
                selected={controller.selectedActive?.id === property.id}
                actionLabel="Review safety"
                onSelect={() => controller.selectActive(property)}
              />
            ))}
            {controller.selectedActive ? (
              <DecisionPanel title={`Flag ${controller.selectedActive.title}`}>
                <label className="block text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">
                  Safety-review reason
                  <textarea
                    value={controller.flagReason}
                    onChange={(event) => controller.setFlagReason(event.target.value)}
                    minLength={10}
                    maxLength={500}
                    className="mt-2 min-h-24 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal"
                  />
                </label>
                <button
                  type="button"
                  onClick={controller.submitFlag}
                  disabled={busy}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 bg-[var(--color-error)] px-4 text-sm text-white disabled:opacity-50"
                >
                  <ShieldAlert size={16} aria-hidden="true" /> Hide and flag property
                </button>
              </DecisionPanel>
            ) : null}
          </ModerationSection>

          {controller.isSuperAdmin ? (
            <ModerationSection
              title="Flagged properties"
              description="Review the original flag context before making the final decision."
              query={controller.flaggedQueue}
              empty="No fraud flags are waiting for final review."
            >
              {controller.flaggedQueue.data?.properties.map((property) => (
                <div key={property.id}>
                  <PropertySummary
                    property={property}
                    selected={controller.selectedFlagged?.id === property.id}
                    actionLabel="Final review"
                    onSelect={() => controller.selectFlagged(property)}
                  />
                  <p className="border-x border-b border-[var(--color-border)] px-5 pb-4 text-sm text-[var(--color-text-subtle)]">
                    Flagged {new Date(property.flagContext.flaggedAt).toLocaleString()} by{" "}
                    {property.flagContext.flaggedBy.name}: {property.flagContext.reason}
                  </p>
                </div>
              ))}
              {controller.selectedFlagged ? (
                <DecisionPanel title={`Resolve ${controller.selectedFlagged.title}`}>
                  <label className="block text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">
                    Final-decision reason
                    <textarea
                      value={controller.resolutionReason}
                      onChange={(event) => controller.setResolutionReason(event.target.value)}
                      minLength={10}
                      maxLength={500}
                      className="mt-2 min-h-24 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal"
                    />
                  </label>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => controller.resolveFlag("RESTORE")}
                      disabled={busy}
                      className="inline-flex min-h-11 items-center justify-center gap-2 border border-[var(--color-success)] text-sm text-[var(--color-success)] disabled:opacity-50"
                    >
                      <RotateCcw size={16} aria-hidden="true" /> Restore publicly
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("Archive this property? Active visits and Deals must already be resolved."))
                          controller.resolveFlag("ARCHIVE");
                      }}
                      disabled={busy}
                      className="inline-flex min-h-11 items-center justify-center gap-2 bg-[var(--color-error)] text-sm text-white disabled:opacity-50"
                    >
                      <Archive size={16} aria-hidden="true" /> Archive listing
                    </button>
                  </div>
                </DecisionPanel>
              ) : null}
              {controller.flaggedQueue.isSuccess && controller.flaggedQueue.data.pagination.total > 0 ? (
                <nav className="flex items-center justify-between gap-4" aria-label="Flagged property pages">
                  <button
                    type="button"
                    onClick={() => controller.setFlaggedPage(Math.max(1, controller.flaggedPage - 1))}
                    disabled={controller.flaggedPage === 1 || controller.flaggedQueue.isFetching}
                    className="min-h-11 border border-[var(--color-primary)] px-4 text-sm disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <p className="text-sm text-[var(--color-text-subtle)]" aria-live="polite">
                    Page {controller.flaggedPage} of {controller.flaggedTotalPages} ·{" "}
                    {controller.flaggedQueue.data.pagination.total} flagged
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      controller.setFlaggedPage(Math.min(controller.flaggedTotalPages, controller.flaggedPage + 1))
                    }
                    disabled={
                      controller.flaggedPage >= controller.flaggedTotalPages || controller.flaggedQueue.isFetching
                    }
                    className="min-h-11 border border-[var(--color-primary)] px-4 text-sm disabled:opacity-50"
                  >
                    Next
                  </button>
                </nav>
              ) : null}
            </ModerationSection>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function ModerationSection({
  title,
  description,
  query,
  empty,
  children,
}: {
  title: string;
  description: string;
  query: {
    isLoading: boolean;
    isError: boolean;
    isSuccess: boolean;
    data: { properties: unknown[] } | undefined;
    refetch(): unknown;
  };
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${title.replaceAll(" ", "-").toLowerCase()}-heading`}>
      <h2 id={`${title.replaceAll(" ", "-").toLowerCase()}-heading`} className="font-serif text-3xl">
        {title}
      </h2>
      <p className="mt-2 text-sm text-[var(--color-text-subtle)]">{description}</p>
      <div className="mt-5 space-y-4">
        {query.isLoading ? <LoadingIndicator label={`Loading ${title.toLowerCase()}…`} /> : null}
        {query.isError ? (
          <AsyncError
            title={`${title} could not be loaded.`}
            message="Confirm your access and retry."
            onRetry={() => void query.refetch()}
          />
        ) : null}
        {query.isSuccess && query.data?.properties.length === 0 ? (
          <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-7 text-center">
            <CheckCircle2 className="mx-auto text-[var(--color-accent)]" size={28} aria-hidden="true" />
            <p className="mt-3 text-sm">{empty}</p>
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}

function PropertySummary({
  property,
  selected,
  actionLabel,
  onSelect,
}: {
  property: PropertyReviewQueueItem;
  selected: boolean;
  actionLabel: string;
  onSelect(): void;
}) {
  return (
    <article
      className={`border bg-[var(--color-surface)] p-5 ${selected ? "border-[var(--color-accent)]" : "border-[var(--color-border)]"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="break-words font-serif text-2xl">{property.title}</h3>
          <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
            {property.owner.name} · {property.owner.email}
          </p>
          <p className="mt-2 text-sm">{formatRent(property.rentAmountMinor)}</p>
          <p className="mt-1 text-sm text-[var(--color-text-subtle)]">{property.address}</p>
        </div>
        <button type="button" onClick={onSelect} className="border border-[var(--color-primary)] px-4 py-2 text-sm">
          {actionLabel}
        </button>
      </div>
    </article>
  );
}

function DecisionPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border border-[var(--color-accent)] bg-[var(--color-surface)] p-5">
      <div className="flex items-center gap-2">
        <AlertTriangle size={18} aria-hidden="true" className="text-[var(--color-accent)]" />
        <h3 className="font-serif text-2xl">{title}</h3>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}
