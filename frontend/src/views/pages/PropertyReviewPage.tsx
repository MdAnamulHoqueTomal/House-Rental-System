import { CheckCircle2, Home, RefreshCw, ShieldAlert, XCircle } from "lucide-react";

import {
  getPropertyReviewErrorMessage,
  type PropertyReviewQueueItem,
  usePropertyReviewController,
} from "../../controllers/properties/use-property-review-controller";
import { formatRentAmount } from "../../shared/rent-formatter";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

/** Permission-scoped staff workspace for reviewing submitted property listings. */
export function PropertyReviewPage() {
  const {
    queue,
    review,
    selectedProperty,
    rejectionReason,
    setRejectionReason,
    actionError,
    successMessage,
    openProperty,
    decide,
  } = usePropertyReviewController();

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--color-bg)] px-6 py-10 text-[var(--color-text)] lg:px-12">
      <div className="mx-auto min-w-0 max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-5 border-b border-[var(--color-border)] pb-7">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Listing operations</p>
            <h1 className="mt-3 break-words font-serif text-5xl [overflow-wrap:anywhere]">Property review queue</h1>
            <p className="mt-3 max-w-2xl text-[var(--color-text-subtle)]">
              Review submitted listing details and verified gallery images before publishing them to public discovery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void queue.refetch()}
            disabled={queue.isFetching}
            className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-primary)] px-4 text-sm disabled:opacity-60"
          >
            <RefreshCw size={16} aria-hidden="true" />
            {queue.isFetching ? "Refreshing…" : "Refresh queue"}
          </button>
        </div>

        <div className="mt-10 grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
          <section className="min-w-0" aria-label="Submitted properties">
            {queue.isLoading ? <LoadingIndicator label="Loading submitted listings…" /> : null}
            {queue.isError ? (
              <AsyncError
                title="Submitted listings could not be loaded."
                message={getPropertyReviewErrorMessage(queue.error)}
                onRetry={() => void queue.refetch()}
              />
            ) : null}
            {queue.isSuccess && queue.data.properties.length === 0 ? (
              <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-10 text-center">
                <CheckCircle2 className="mx-auto text-[var(--color-accent)]" size={32} aria-hidden="true" />
                <h2 className="mt-4 font-serif text-3xl">No listings are waiting.</h2>
                <p className="mt-2 text-sm text-[var(--color-text-subtle)]">The moderation queue is currently clear.</p>
              </div>
            ) : null}
            {queue.isSuccess && queue.data.properties.length > 0 ? (
              <div className="grid gap-5 md:grid-cols-2">
                {queue.data.properties.map((property) => (
                  <ReviewQueueCard
                    key={property.id}
                    property={property}
                    selected={property.id === selectedProperty?.id}
                    onOpen={() => openProperty(property)}
                  />
                ))}
              </div>
            ) : null}
          </section>

          <aside className="h-fit min-w-0 overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)] p-6 xl:sticky xl:top-8">
            {selectedProperty ? (
              <>
                <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">Publication decision</p>
                <h2 className="mt-2 break-words font-serif text-3xl [overflow-wrap:anywhere]">
                  {selectedProperty.title}
                </h2>
                <p className="mt-2 break-words text-sm text-[var(--color-text-subtle)] [overflow-wrap:anywhere]">
                  Submitted by {selectedProperty.owner.name} · {selectedProperty.owner.email}
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
                  <PropertyFact label="Monthly rent" value={formatRentAmount(selectedProperty.rentAmountMinor)} />
                  <PropertyFact label="Type" value={selectedProperty.type.replaceAll("_", " ")} />
                  <PropertyFact label="Bedrooms" value={String(selectedProperty.bedrooms)} />
                  <PropertyFact label="Bathrooms" value={String(selectedProperty.bathrooms)} />
                </div>
                <p className="mt-5 break-words text-sm leading-6 [overflow-wrap:anywhere]">
                  {selectedProperty.description}
                </p>
                <p className="mt-4 break-words border-l-2 border-[var(--color-accent)] pl-3 text-sm text-[var(--color-text-subtle)] [overflow-wrap:anywhere]">
                  {selectedProperty.address}
                </p>

                {selectedProperty.media.length > 0 ? (
                  <div className="mt-6 grid min-w-0 grid-cols-2 gap-3">
                    {selectedProperty.media.map((asset, index) => (
                      <img
                        key={`${asset.secureUrl}-${index}`}
                        src={asset.secureUrl}
                        alt={`${selectedProperty.title} review image ${index + 1}`}
                        loading="lazy"
                        decoding="async"
                        width={asset.width}
                        height={asset.height}
                        className="aspect-[4/3] min-w-0 w-full object-cover"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-6 border border-[var(--color-border)] p-4 text-sm text-[var(--color-text-subtle)]">
                    No gallery images were submitted with this listing.
                  </p>
                )}

                <label className="mt-7 block text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
                  Rejection reason
                  <textarea
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    minLength={3}
                    maxLength={500}
                    placeholder="Required only when rejecting"
                    className="mt-2 min-h-28 w-full max-w-full break-words border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal [overflow-wrap:anywhere]"
                  />
                </label>

                {actionError ? (
                  <div className="mt-4 text-sm text-[var(--color-error)]" role="alert">
                    <p>{actionError}</p>
                  </div>
                ) : null}

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => decide("REJECT")}
                    disabled={review.isPending}
                    className="inline-flex min-h-12 items-center justify-center gap-2 border border-[var(--color-error)] text-sm text-[var(--color-error)] disabled:opacity-50"
                  >
                    <XCircle size={17} aria-hidden="true" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => decide("APPROVE")}
                    disabled={review.isPending}
                    className="inline-flex min-h-12 items-center justify-center gap-2 bg-[var(--color-primary)] text-sm text-white disabled:opacity-50"
                  >
                    <CheckCircle2 size={17} aria-hidden="true" />
                    {review.isPending ? "Publishing…" : "Approve & publish"}
                  </button>
                </div>
              </>
            ) : (
              <div className="py-16 text-center text-[var(--color-text-subtle)]">
                <ShieldAlert className="mx-auto" size={32} aria-hidden="true" />
                <p className="mt-4 font-serif text-2xl">Select a listing to review.</p>
              </div>
            )}
            {successMessage ? (
              <p
                className="mt-4 border border-[var(--color-success)] p-4 text-sm text-[var(--color-success)]"
                role="status"
              >
                {successMessage}
              </p>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}

function ReviewQueueCard({
  property,
  selected,
  onOpen,
}: {
  property: PropertyReviewQueueItem;
  selected: boolean;
  onOpen: () => void;
}) {
  return (
    <article
      className={`min-w-0 overflow-hidden border bg-[var(--color-surface)] ${selected ? "border-[var(--color-accent)]" : "border-[var(--color-border)]"}`}
    >
      <div className="aspect-[16/9] bg-[var(--color-surface-alt)]">
        {property.media[0] ? (
          <img
            src={property.media[0].secureUrl}
            alt={`${property.title} cover`}
            loading="lazy"
            decoding="async"
            width={property.media[0].width}
            height={property.media[0].height}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[var(--color-text-subtle)]">
            <Home size={30} aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="p-5">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">{property.type}</p>
        <h2 className="mt-2 break-words font-serif text-2xl [overflow-wrap:anywhere]">{property.title}</h2>
        <p className="mt-2 break-words text-sm text-[var(--color-text-subtle)] [overflow-wrap:anywhere]">
          {property.owner.name}
        </p>
        <div className="mt-5 flex min-w-0 flex-wrap items-center justify-between gap-4">
          <strong className="break-words [overflow-wrap:anywhere]">{formatRentAmount(property.rentAmountMinor)}</strong>
          <button
            type="button"
            onClick={onOpen}
            className="shrink-0 border border-[var(--color-primary)] px-4 py-2 text-sm"
            aria-label={`Review ${property.title}`}
          >
            Review listing
          </button>
        </div>
      </div>
    </article>
  );
}

function PropertyFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 overflow-hidden border border-[var(--color-border)] p-3">
      <p className="text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">{label}</p>
      <p className="mt-1 break-words font-medium [overflow-wrap:anywhere]">{value}</p>
    </div>
  );
}
