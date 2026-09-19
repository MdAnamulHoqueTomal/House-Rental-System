import { Link } from "react-router-dom";

import type { HomeProperty } from "../../../controllers/home/use-home-controller";
import { formatRent } from "../../../shared/rent-formatter";

const iconClass = "h-6 w-6 shrink-0";

/** Renders one database-backed, public property preview and its canonical detail link. */
export function PropertyCard({ property, buildingIcon }: { property: HomeProperty; buildingIcon: string }) {
  return (
    <article className="min-w-0 overflow-hidden bg-[#eadbd3] transition hover:shadow-md">
      <PropertyImage property={property} className="h-52 w-full object-cover" />
      <div className="min-w-0 p-5">
        <p className="text-xs uppercase tracking-[0.16em] text-[#706541]">{property.type}</p>
        <h3 className="mt-3 [overflow-wrap:anywhere] font-serif text-2xl leading-tight text-[#322d26]">
          {property.title}
        </h3>
        <p className="mt-2 [overflow-wrap:anywhere] text-[#554d42]">{property.address}</p>
        <p className="mt-4 font-serif text-2xl text-[#403b22]">{formatRent(property.rentAmountMinor)}</p>
        <PropertyFacts property={property} buildingIcon={buildingIcon} />
        <Link
          to={`/properties/${property.id}`}
          className="mt-6 inline-flex min-h-11 items-center border border-[#403b22] px-4 text-sm text-[#403b22]"
          aria-label={`View ${property.title}`}
        >
          View home
        </Link>
      </div>
    </article>
  );
}

/** Renders facts present in the authoritative public property representation. */
export function PropertyFacts({ property, buildingIcon }: { property: HomeProperty; buildingIcon: string }) {
  return (
    <div className="mt-8 flex flex-wrap gap-x-7 gap-y-4 text-sm text-[#554d42]">
      <Fact icon={buildingIcon} value={property.type} />
      <Fact icon="/media/figma-home/icon-bed.svg" value={`${property.bedrooms} beds`} />
      <Fact icon="/media/figma-home/icon-bath.svg" value={`${property.bathrooms} baths`} />
    </div>
  );
}

/** Uses verified public media when present and an honest neutral placeholder otherwise. */
export function PropertyImage({ property, className }: { property: HomeProperty; className: string }) {
  const image = property.media[0];
  return image ? (
    <img
      src={image.secureUrl}
      alt={`${property.title} exterior`}
      loading="lazy"
      decoding="async"
      width={image.width}
      height={image.height}
      className={className}
    />
  ) : (
    <div
      className={`${className} flex items-center justify-center bg-[linear-gradient(135deg,#d6ccc2,#eee7e1)] p-6 text-center text-sm text-[#706541]`}
      role="img"
      aria-label={`${property.title} has no public image`}
    >
      Image not available
    </div>
  );
}

function Fact({ icon, value }: { icon: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <img src={icon} alt="" className={iconClass} />
      <span>{value}</span>
    </span>
  );
}
