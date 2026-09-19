import { Link } from "react-router-dom";

import type { HomeProperty } from "../../../controllers/home/use-home-controller";
import type { HomeContent } from "../../../models/home/home.model";
import { formatRent } from "../../../shared/rent-formatter";
import { AsyncError, Skeleton } from "../shared/AsyncFeedback";
import { PropertyCard, PropertyFacts, PropertyImage } from "./PropertyCard";

interface FeaturedPropertySectionProps {
  content: HomeContent;
  properties: HomeProperty[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/** Displays only live public inventory; marketing content remains available if inventory is unavailable. */
export function FeaturedPropertySection({
  content,
  properties,
  isLoading,
  isError,
  onRetry,
}: FeaturedPropertySectionProps) {
  const featuredProperty = properties[0] ?? null;
  const previewProperties = properties.slice(1);

  return (
    <section id="browse" className="mx-auto max-w-[1720px] px-5 py-20 sm:px-8 lg:px-12 lg:py-28 xl:px-20">
      <div className="grid items-end gap-14 lg:grid-cols-[0.95fr_1.05fr]">
        <div>
          <div className="mb-6 flex items-center gap-4">
            <img src={content.assets.logoFeature} alt="" className="h-12 w-12 object-contain" />
            <p className="text-sm uppercase tracking-[0.18em] text-[#706541]">Featured rental</p>
          </div>
          <h2 className="font-serif text-[clamp(2.7rem,5vw,5.2rem)] leading-[1.02] text-[#403b22]">
            Homes that make the decision easier
          </h2>
          <p className="mt-5 max-w-[610px] text-lg leading-8 text-[#84796b]">
            Browse the live reviewed collection for authoritative availability, pricing, and property details.
          </p>
          <Link
            to="/properties"
            className="mt-8 inline-flex min-h-11 cursor-pointer items-center gap-3 rounded border border-[#403b22] bg-[#403b22] px-5 text-sm text-white transition hover:bg-[#322d26]"
          >
            Explore all homes
            <img src={content.assets.arrowLight} alt="" className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? <FeaturedPropertySkeleton /> : null}
        {!isLoading && isError ? (
          <AsyncError
            title="Live homes could not be loaded."
            message="The marketing page is still available. Retry to load current reviewed listings."
            onRetry={onRetry}
          />
        ) : null}
        {!isLoading && !isError && !featuredProperty ? (
          <div className="flex min-h-[360px] items-center justify-center bg-[#e9ded6] p-8 text-center">
            <div>
              <h3 className="font-serif text-3xl text-[#403b22]">No homes are currently available.</h3>
              <p className="mt-3 max-w-md leading-7 text-[#706541]">
                New listings will appear here only after owner verification and staff approval.
              </p>
            </div>
          </div>
        ) : null}
        {!isLoading && !isError && featuredProperty ? (
          <article className="grid gap-5 bg-[#e9ded6] p-4 sm:grid-cols-[1fr_0.85fr]">
            <PropertyImage property={featuredProperty} className="h-full min-h-[360px] w-full rounded object-cover" />
            <div className="flex min-w-0 flex-col justify-between p-2 sm:p-4">
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-[#706541]">{featuredProperty.type}</p>
                <h3 className="mt-4 [overflow-wrap:anywhere] font-serif text-4xl leading-tight text-[#403b22]">
                  {featuredProperty.title}
                </h3>
                <p className="mt-3 [overflow-wrap:anywhere] text-lg text-[#706541]">{featuredProperty.address}</p>
                <p className="mt-4 font-serif text-2xl text-[#403b22]">
                  {formatRent(featuredProperty.rentAmountMinor)}
                </p>
              </div>
              <div>
                <PropertyFacts property={featuredProperty} buildingIcon={content.assets.buildingIcon} />
                <Link
                  to={`/properties/${featuredProperty.id}`}
                  className="mt-6 inline-flex min-h-11 items-center border border-[#403b22] px-5 text-sm text-[#403b22]"
                >
                  View featured home
                </Link>
              </div>
            </div>
          </article>
        ) : null}
      </div>

      {!isLoading && !isError && featuredProperty ? (
        <div className="mt-16">
          <div className="mb-8 text-center">
            <p className="text-sm uppercase tracking-[0.18em] text-[#706541]">Current properties</p>
            <h2 className="mt-3 font-serif text-4xl leading-tight text-[#403b22]">More available homes</h2>
          </div>
          {previewProperties.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {previewProperties.map((property) => (
                <PropertyCard key={property.id} property={property} buildingIcon={content.assets.buildingIcon} />
              ))}
            </div>
          ) : (
            <p className="text-center text-[#706541]">No additional reviewed homes are available right now.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

function FeaturedPropertySkeleton() {
  return (
    <div className="grid min-h-[360px] gap-5 bg-[#e9ded6] p-4 sm:grid-cols-[1fr_0.85fr]" role="status">
      <Skeleton className="min-h-[328px] rounded" />
      <div className="space-y-5 p-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-5 w-3/4" />
        <span className="sr-only">Loading current properties…</span>
      </div>
    </div>
  );
}
