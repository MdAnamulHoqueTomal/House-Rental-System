import { ArrowRight, Bath, BedDouble, ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";

import { usePropertySearchController } from "../../controllers/properties/use-property-search-controller";
import { formatRent } from "../../shared/rent-formatter";
import { AsyncError, PropertyGridSkeleton } from "../components/shared/AsyncFeedback";
import { Navbar } from "../layouts/shared/Navbar";

const propertyTypes = ["All homes", "APARTMENT", "HOUSE", "CONDO", "TOWNHOUSE", "STUDIO", "ROOM"];
const PropertyDiscoveryMap = lazy(() =>
  import("../components/properties/PropertyDiscoveryMap").then((module) => ({
    default: module.PropertyDiscoveryMap,
  })),
);

/** Figma-inspired editorial public listing discovery page. */
export function PropertySearchPage() {
  const {
    filters,
    setFilters,
    properties,
    markers,
    markerMeta,
    isLoading,
    isError,
    refetch,
    applyFilters,
    applyMapBounds,
    isRefreshing,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = usePropertySearchController();
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const effectiveSelectedPropertyId = markers.some((property) => property.id === selectedPropertyId)
    ? selectedPropertyId
    : null;

  function selectFromMap(propertyId: string) {
    setSelectedPropertyId(propertyId);
    document.getElementById(`property-card-${propertyId}`)?.scrollIntoView({ block: "nearest" });
  }

  return (
    <main className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]">
      <div className="mx-auto max-w-[1440px] px-6 py-6 lg:px-10">
        <Navbar />
      </div>
      <section className="mx-auto grid max-w-[1440px] gap-12 px-6 pb-16 pt-12 lg:grid-cols-[minmax(0,1fr)_420px] lg:px-10 lg:pt-24">
        <div>
          <p className="mb-5 text-sm uppercase tracking-[0.16em] text-[var(--color-accent)]">Find your next home</p>
          <h1 className="max-w-3xl font-serif text-5xl leading-[1.05] tracking-[-0.04em] lg:text-7xl">
            A considered place to begin your next chapter.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--color-text-subtle)]">
            Explore reviewed rental homes with transparent details, beautiful spaces, and a guided visit process.
          </p>
        </div>
        <aside className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[0_20px_60px_rgba(64,59,34,0.08)]">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="font-serif text-2xl">Refine your search</h2>
            <SlidersHorizontal size={18} />
          </div>
          <label className="block text-xs uppercase tracking-[0.14em] text-[var(--color-text-subtle)]">
            Property type
            <select
              className="mt-2 w-full appearance-none border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3 text-sm"
              value={filters.type ?? ""}
              onChange={(event) =>
                setFilters((current) =>
                  event.target.value ? { ...current, type: event.target.value } : omitFilter(current, "type"),
                )
              }
            >
              {propertyTypes.map((type) => (
                <option key={type} value={type === "All homes" ? "" : type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-xs uppercase tracking-[0.14em] text-[var(--color-text-subtle)]">
              Min rent
              <input
                className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-3 text-sm"
                type="number"
                min="0"
                placeholder="BDT"
                onChange={(event) =>
                  setFilters((current) =>
                    event.target.value
                      ? { ...current, minRentAmountMinor: Number(event.target.value) * 100 }
                      : omitFilter(current, "minRentAmountMinor"),
                  )
                }
              />
            </label>
            <label className="text-xs uppercase tracking-[0.14em] text-[var(--color-text-subtle)]">
              Bedrooms
              <select
                className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-3 text-sm"
                value={filters.bedrooms ?? ""}
                onChange={(event) =>
                  setFilters((current) =>
                    event.target.value
                      ? { ...current, bedrooms: Number(event.target.value) }
                      : omitFilter(current, "bedrooms"),
                  )
                }
              >
                <option value="">Any</option>
                {[1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value}+
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            className="mt-6 flex w-full items-center justify-center gap-2 bg-[var(--color-primary)] px-5 py-3 text-sm text-white hover:bg-[var(--color-primary-hover)]"
            onClick={applyFilters}
            disabled={isRefreshing}
            aria-busy={isRefreshing}
          >
            <Search size={16} aria-hidden="true" /> {isRefreshing ? "Updating homes…" : "Search homes"}
          </button>
        </aside>
      </section>
      <section className="mx-auto max-w-[1440px] px-6 pb-24 lg:px-10">
        <div className="mb-8 flex items-end justify-between border-b border-[var(--color-border)] pb-5">
          <div>
            <p className="text-sm uppercase tracking-[0.15em] text-[var(--color-accent)]">Active residences</p>
            <h2 className="mt-2 font-serif text-4xl">The current collection</h2>
          </div>
          <span className="text-sm text-[var(--color-text-subtle)]">{properties.length} homes</span>
        </div>
        {isRefreshing ? (
          <p
            className="mb-4 text-right text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]"
            role="status"
          >
            Updating the collection…
          </p>
        ) : null}
        {isLoading ? <PropertyGridSkeleton /> : null}
        {isError && (
          <AsyncError
            title="The collection could not be loaded."
            message="Check your connection and try searching again."
            onRetry={() => void refetch()}
          />
        )}
        {!isLoading && !isError && properties.length === 0 && (
          <p className="py-16 text-center text-[var(--color-text-subtle)]">No active homes match these filters yet.</p>
        )}
        <div className="mb-12">
          <Suspense
            fallback={
              <div
                className="flex h-[28rem] items-center justify-center border border-[var(--color-border)]"
                role="status"
              >
                Loading property map…
              </div>
            }
          >
            <PropertyDiscoveryMap
              properties={markers}
              bounds={{ west: filters.west, south: filters.south, east: filters.east, north: filters.north }}
              selectedPropertyId={effectiveSelectedPropertyId}
              onSelectProperty={selectFromMap}
              onBoundsChange={applyMapBounds}
              markerMeta={markerMeta}
            />
          </Suspense>
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {properties.map((property) => (
            <article
              key={property.id}
              id={`property-card-${property.id}`}
              className={`group min-w-0 overflow-hidden border bg-[var(--color-surface)] ${
                property.id === effectiveSelectedPropertyId
                  ? "border-[var(--color-border-strong)] ring-2 ring-[var(--color-accent)]"
                  : "border-[var(--color-border)]"
              }`}
              onFocusCapture={() => setSelectedPropertyId(property.id)}
            >
              <div className="aspect-[4/3] bg-[var(--color-surface-alt)]">
                {property.media[0] ? (
                  <img
                    src={property.media[0].secureUrl}
                    alt={`${property.title} exterior`}
                    loading="lazy"
                    decoding="async"
                    width={property.media[0].width}
                    height={property.media[0].height}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="h-full bg-[linear-gradient(135deg,#d6ccc2,#eee7e1)]" />
                )}
              </div>
              <div className="min-w-0 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-[0.15em] text-[var(--color-accent)]">
                  <span>{property.type}</span>
                  <span>{property.availability === "RESERVED" ? "Reserved" : "Available"}</span>
                </div>
                <h3 className="mt-3 [overflow-wrap:anywhere] font-serif text-3xl">{property.title}</h3>
                <p className="mt-2 [overflow-wrap:anywhere] text-sm text-[var(--color-text-subtle)]">
                  {property.address}
                </p>
                <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm text-[var(--color-text-muted)]">
                  <span className="flex items-center gap-1">
                    <BedDouble size={16} aria-hidden="true" />
                    {property.bedrooms} beds
                  </span>
                  <span className="flex items-center gap-1">
                    <Bath size={16} aria-hidden="true" />
                    {property.bathrooms} baths
                  </span>
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
                  <strong className="min-w-0 [overflow-wrap:anywhere] font-serif text-xl">
                    {formatRent(property.rentAmountMinor)}
                  </strong>
                  <Link
                    to={`/properties/${property.id}`}
                    className="flex shrink-0 items-center gap-2 text-sm text-[var(--color-primary)]"
                    aria-label={`View ${property.title}`}
                  >
                    View home <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
                <button
                  type="button"
                  className="mt-4 text-xs uppercase tracking-[0.12em] text-[var(--color-accent)] underline underline-offset-4"
                  onClick={() => setSelectedPropertyId(property.id)}
                  aria-pressed={property.id === effectiveSelectedPropertyId}
                >
                  Show on map
                </button>
              </div>
            </article>
          ))}
        </div>
        {properties.length > 0 ? (
          <button
            type="button"
            className="mx-auto mt-10 flex items-center gap-2 border border-[var(--color-primary)] px-5 py-3 text-sm hover:bg-[var(--color-primary)] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!hasNextPage || isFetchingNextPage}
            onClick={() => void fetchNextPage()}
            aria-busy={isFetchingNextPage}
          >
            {isFetchingNextPage ? "Loading more homes…" : hasNextPage ? "Load more" : "All homes loaded"}{" "}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        ) : null}
      </section>
    </main>
  );
}

function omitFilter<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const { [key]: _removed, ...rest } = value;
  return rest;
}
