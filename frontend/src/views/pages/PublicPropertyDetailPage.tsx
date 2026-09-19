import { ArrowLeft, Bath, BedDouble, MapPin } from "lucide-react";
import type { PublicViewingSlotDto } from "@rental/contracts";
import { useState } from "react";
import { Link } from "react-router-dom";

import { usePublicPropertyController } from "../../controllers/properties/use-public-property-controller";
import { formatRent } from "../../shared/rent-formatter";
import { AsyncError, Skeleton } from "../components/shared/AsyncFeedback";
import { Navbar } from "../layouts/shared/Navbar";

/** Anonymous-safe detail page backed exclusively by the ACTIVE-only public API. */
export function PublicPropertyDetailPage() {
  const { property, errorState, user, requestVisit, hasActiveRequest, requestError } = usePublicPropertyController();

  return (
    <main className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]">
      <div className="mx-auto max-w-[1440px] px-6 py-6 lg:px-10">
        <Navbar />
      </div>

      {property.isLoading ? <PropertyDetailSkeleton /> : null}
      {property.isError && errorState?.kind !== "recoverable" ? (
        <section className="mx-auto max-w-3xl px-6 py-24 text-center">
          <h1 className="font-serif text-5xl">This home is not publicly available.</h1>
          <p className="mt-4 text-[var(--color-text-subtle)]">
            It may still be under review, no longer active, or the address may be incorrect.
          </p>
          <Link
            to="/properties"
            className="mt-8 inline-flex items-center gap-2 border border-[var(--color-primary)] px-5 py-3 text-sm"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back to properties
          </Link>
        </section>
      ) : null}
      {property.isError && errorState?.kind === "recoverable" ? (
        <div className="mx-auto max-w-3xl px-6 py-24">
          <AsyncError
            title="This home could not be loaded."
            message={errorState.message}
            onRetry={() => void property.refetch()}
          />
        </div>
      ) : null}
      {property.isSuccess ? (
        <article className="mx-auto max-w-7xl px-6 pb-20 pt-10 lg:px-10">
          <Link
            to="/properties"
            className="inline-flex items-center gap-2 text-sm text-[var(--color-text-subtle)] hover:text-[var(--color-primary)]"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back to properties
          </Link>

          <div className="mt-8 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.7fr)]">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              {property.data.property.media.length > 0 ? (
                property.data.property.media.map((asset, index) => (
                  <img
                    key={`${asset.secureUrl}-${index}`}
                    src={asset.secureUrl}
                    alt={`${property.data.property.title} image ${index + 1}`}
                    loading={index === 0 ? "eager" : "lazy"}
                    decoding="async"
                    fetchPriority={index === 0 ? "high" : "auto"}
                    width={asset.width}
                    height={asset.height}
                    className={`w-full object-cover ${index === 0 ? "aspect-[16/10] sm:col-span-2" : "aspect-[4/3]"}`}
                  />
                ))
              ) : (
                <div className="aspect-[16/10] bg-[linear-gradient(135deg,#d6ccc2,#eee7e1)] sm:col-span-2" />
              )}
            </div>

            <div className="h-fit min-w-0 border border-[var(--color-border)] bg-[var(--color-surface)] p-7 lg:sticky lg:top-8">
              <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">
                {property.data.property.type.replaceAll("_", " ")}
              </p>
              <span className="mt-4 inline-flex border border-[var(--color-border)] px-3 py-1 text-xs uppercase tracking-[0.12em]">
                {property.data.property.availability === "RESERVED" ? "Reserved" : "Available"}
              </span>
              <h1 className="mt-3 [overflow-wrap:anywhere] font-serif text-5xl leading-tight">
                {property.data.property.title}
              </h1>
              <p className="mt-4 flex items-start gap-2 text-sm text-[var(--color-text-subtle)]">
                <MapPin size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{property.data.property.address}</span>
              </p>
              <strong className="mt-7 block [overflow-wrap:anywhere] font-serif text-3xl">
                {formatRent(property.data.property.rentAmountMinor)}
              </strong>
              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 border-y border-[var(--color-border)] py-5 text-sm">
                <span className="flex items-center gap-2">
                  <BedDouble size={18} aria-hidden="true" /> {property.data.property.bedrooms} bedrooms
                </span>
                <span className="flex items-center gap-2">
                  <Bath size={18} aria-hidden="true" /> {property.data.property.bathrooms} bathrooms
                </span>
              </div>
              <p className="mt-6 [overflow-wrap:anywhere] leading-7 text-[var(--color-text-subtle)]">
                {property.data.property.description}
              </p>
              {property.data.property.amenities.length > 0 ? (
                <section className="mt-7" aria-labelledby="amenities-heading">
                  <h2 id="amenities-heading" className="font-serif text-2xl">
                    Amenities
                  </h2>
                  <ul className="mt-3 grid grid-cols-2 gap-2 text-sm text-[var(--color-text-subtle)]">
                    {property.data.property.amenities.map((amenity) => (
                      <li key={amenity} className="min-w-0 [overflow-wrap:anywhere]">
                        • {amenity}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <VisitRequestAction
                availability={property.data.property.availability}
                user={user}
                hasActiveRequest={hasActiveRequest}
                isPending={requestVisit?.isPending ?? false}
                isSuccess={requestVisit?.isSuccess ?? false}
                error={requestError}
                viewingSlots={property.data.property.viewingSlots ?? []}
                onRequest={(slot) => requestVisit?.mutate(slot)}
              />
            </div>
          </div>
        </article>
      ) : null}
    </main>
  );
}

function VisitRequestAction({
  availability,
  user,
  hasActiveRequest,
  isPending,
  isSuccess,
  error,
  viewingSlots,
  onRequest,
}: {
  availability: "AVAILABLE" | "RESERVED" | "RENTED" | "UNAVAILABLE";
  user: ReturnType<typeof usePublicPropertyController>["user"];
  hasActiveRequest: boolean | undefined;
  isPending: boolean;
  isSuccess: boolean;
  error: string | null | undefined;
  viewingSlots: PublicViewingSlotDto[];
  onRequest: (slot?: PublicViewingSlotDto) => void;
}) {
  const [selectedSlotId, setSelectedSlotId] = useState(
    viewingSlots.find((slot) => slot.remainingCapacity > 0)?.id ?? "",
  );
  const hasAvailableSlot = viewingSlots.some((slot) => slot.remainingCapacity > 0);
  if (availability !== "AVAILABLE") {
    return (
      <div className="mt-8 border border-[var(--color-border)] bg-[var(--color-bg)] p-4" role="status">
        <p className="font-medium">Already booked</p>
        <p className="mt-1 text-sm text-[var(--color-text-subtle)]">
          This home is reserved through an active Deal and cannot accept another visit request.
        </p>
      </div>
    );
  }
  if (hasActiveRequest || isSuccess) {
    return (
      <div className="mt-8 border border-[var(--color-accent)] p-4" role="status">
        <p className="font-medium">Visit request submitted.</p>
        <Link to="/my-visits" className="mt-2 inline-flex text-sm underline underline-offset-4">
          Track it in My Visits
        </Link>
      </div>
    );
  }
  if (!user) {
    return (
      <Link
        to="/login"
        className="mt-8 flex min-h-12 items-center justify-center bg-[var(--color-primary)] px-5 text-sm text-white"
      >
        Sign in to request a visit
      </Link>
    );
  }
  if (user.role !== "CLIENT") {
    return (
      <p className="mt-8 border border-[var(--color-border)] p-4 text-sm text-[var(--color-text-subtle)]">
        Visit requests are available only to verified Client accounts.
      </p>
    );
  }
  if (user.verificationStatus !== "APPROVED") {
    return (
      <Link
        to="/verification"
        className="mt-8 flex min-h-12 items-center justify-center border border-[var(--color-primary)] px-5 text-sm"
      >
        Complete Client verification
      </Link>
    );
  }
  return (
    <div className="mt-8">
      {viewingSlots.length > 0 ? (
        <fieldset className="mb-4 space-y-2">
          <legend className="mb-2 font-medium">Choose an available viewing time</legend>
          {viewingSlots.map((slot) => (
            <label
              key={slot.id}
              className={`flex items-start gap-3 border border-[var(--color-border)] p-3 text-sm ${slot.remainingCapacity > 0 ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
            >
              <input
                type="radio"
                name="viewing-slot"
                value={slot.id}
                checked={selectedSlotId === slot.id}
                onChange={() => setSelectedSlotId(slot.id)}
                disabled={slot.remainingCapacity === 0}
                className="mt-1"
              />
              <span>
                <strong className="block font-medium">
                  {new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: slot.timezone,
                  }).format(new Date(slot.startAt))}
                </strong>
                <span className="text-xs text-[var(--color-text-subtle)]">
                  {slot.remainingCapacity} of {slot.capacity} places remaining · {slot.timezone}
                </span>
              </span>
            </label>
          ))}
          {!hasAvailableSlot ? (
            <p className="text-sm text-[var(--color-text-subtle)]">All published viewing times are currently full.</p>
          ) : null}
        </fieldset>
      ) : (
        <p className="mb-4 text-sm text-[var(--color-text-subtle)]">
          This legacy listing has no published viewing slots. Submit a general request for staff coordination.
        </p>
      )}
      <button
        type="button"
        onClick={() => onRequest(viewingSlots.find((slot) => slot.id === selectedSlotId))}
        disabled={isPending || (viewingSlots.length > 0 && (!hasAvailableSlot || !selectedSlotId))}
        className="flex min-h-12 w-full items-center justify-center bg-[var(--color-primary)] px-5 text-sm text-white disabled:opacity-50"
      >
        {isPending
          ? "Submitting request…"
          : viewingSlots.length > 0
            ? "Request selected time"
            : "Request a mediated visit"}
      </button>
      {error ? (
        <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PropertyDetailSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-6 pb-20 pt-16 lg:px-10" role="status" aria-label="Loading this home">
      <Skeleton className="h-4 w-36" />
      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.7fr)]">
        <Skeleton className="aspect-[16/10]" />
        <div className="space-y-5 border border-[var(--color-border)] bg-[var(--color-surface)] p-7">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-14 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
      <span className="sr-only">Loading this home…</span>
    </div>
  );
}
