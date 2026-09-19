import "leaflet/dist/leaflet.css";

import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { Link } from "react-router-dom";

import { MAP_ATTRIBUTION, MAP_MAX_ZOOM, MAP_MIN_ZOOM, MAP_TILE_URL } from "../../../config/map";
import type {
  PropertyMapBounds,
  PropertyMapMarker,
} from "../../../controllers/properties/use-property-search-controller";

interface PropertyDiscoveryMapProps {
  properties: PropertyMapMarker[];
  bounds: PropertyMapBounds;
  selectedPropertyId: string | null;
  onSelectProperty: (propertyId: string) => void;
  onBoundsChange: (bounds: PropertyMapBounds) => boolean;
  markerMeta?: { cap: number; truncated: boolean };
}

/** Interactive public map synchronized with the existing geospatial property search. */
export function PropertyDiscoveryMap({
  properties,
  bounds,
  selectedPropertyId,
  onSelectProperty,
  onBoundsChange,
  markerMeta = { cap: 500, truncated: false },
}: PropertyDiscoveryMapProps) {
  const [boundsMessage, setBoundsMessage] = useState<string | null>(null);
  const mappedProperties = useMemo(() => properties.filter(hasValidLocation), [properties]);
  const selectedProperty = mappedProperties.find((property) => property.id === selectedPropertyId) ?? null;

  return (
    <section aria-labelledby="property-map-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm uppercase tracking-[0.15em] text-[var(--color-accent)]">Map search</p>
          <h2 id="property-map-heading" className="mt-2 font-serif text-4xl">
            Explore the current area
          </h2>
        </div>
        <p className="max-w-md text-sm text-[var(--color-text-subtle)]">
          Move or zoom the map to refresh the collection. Scroll zoom is disabled to keep page navigation predictable.
        </p>
      </div>

      <div className="overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)]">
        <MapContainer
          bounds={[
            [bounds.south, bounds.west],
            [bounds.north, bounds.east],
          ]}
          minZoom={MAP_MIN_ZOOM}
          maxZoom={MAP_MAX_ZOOM}
          scrollWheelZoom={false}
          className="h-[28rem] w-full"
        >
          <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
          <MapBoundsObserver onBoundsChange={onBoundsChange} onMessage={setBoundsMessage} />
          <SelectedPropertyFocus property={selectedProperty} />
          {mappedProperties.map((property) => {
            const [longitude, latitude] = property.location.coordinates;
            const isSelected = property.id === selectedPropertyId;
            return (
              <CircleMarker
                key={property.id}
                center={[latitude, longitude]}
                radius={isSelected ? 11 : 8}
                pathOptions={{
                  color: isSelected ? "var(--color-primary-hover)" : "var(--color-primary)",
                  fillColor: isSelected ? "var(--color-accent)" : "var(--color-surface)",
                  fillOpacity: 0.95,
                  weight: isSelected ? 4 : 2,
                }}
                eventHandlers={{ click: () => onSelectProperty(property.id) }}
              >
                <Tooltip>{property.title}</Tooltip>
                <Popup>
                  <strong>{property.title}</strong>
                  <br />
                  <span>{property.address}</span>
                  <br />
                  <Link to={`/properties/${property.id}`}>View home</Link>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-[var(--color-text-subtle)]">
        <p role="status">
          {boundsMessage ??
            (mappedProperties.length === 0
              ? "No active homes match this map area. The map remains available to search another area."
              : `${mappedProperties.length} mapped homes in this search area.`)}
        </p>
        {mappedProperties.length < properties.length ? (
          <p>
            {properties.length - mappedProperties.length} homes have invalid coordinates and remain available in the
            list.
          </p>
        ) : null}
      </div>
      {markerMeta.truncated ? (
        <p className="mt-2 text-xs text-[var(--color-error)]" role="alert">
          This dense area reached the {markerMeta.cap}-marker safety limit. Zoom in to see every eligible home.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-[var(--color-text-subtle)]">
        Map tiles are an orientation aid. Property details and links remain available without map tiles.
      </p>
      <ol className="sr-only" aria-label="Accessible map property locations">
        {properties.map((property) => (
          <li key={property.id}>
            <Link to={`/properties/${property.id}`}>{property.title}</Link>, {property.address}
            {hasValidLocation(property)
              ? ` at latitude ${property.location.coordinates[1]}, longitude ${property.location.coordinates[0]}`
              : ", location unavailable"}
          </li>
        ))}
      </ol>
    </section>
  );
}

function MapBoundsObserver({
  onBoundsChange,
  onMessage,
}: {
  onBoundsChange: (bounds: PropertyMapBounds) => boolean;
  onMessage: (message: string | null) => void;
}) {
  useMapEvents({
    moveend(event) {
      const bounds = event.target.getBounds();
      const accepted = onBoundsChange({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      });
      onMessage(
        accepted
          ? "Map area applied to the property search."
          : "Zoom in to search this area; the platform limits public map searches to 10,000 km².",
      );
    },
  });
  return null;
}

function SelectedPropertyFocus({ property }: { property: PropertyMapMarker | null }) {
  const map = useMap();
  useEffect(() => {
    if (!property || !hasValidLocation(property)) return;
    const [longitude, latitude] = property.location.coordinates;
    map.panTo([latitude, longitude], { animate: false });
  }, [map, property]);
  return null;
}

function hasValidLocation(property: PropertyMapMarker) {
  const [longitude, latitude] = property.location.coordinates;
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= -180 &&
    longitude <= 180 &&
    latitude >= -90 &&
    latitude <= 90
  );
}
