import "leaflet/dist/leaflet.css";

import type { AddressCandidateDto } from "@rental/contracts";
import { useEffect, useId, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Search } from "lucide-react";

import { MAP_ATTRIBUTION, MAP_MAX_ZOOM, MAP_MIN_ZOOM, MAP_TILE_URL } from "../../../config/map";
import { useGeocodingController } from "../../../controllers/properties/use-geocoding-controller";

interface AddressMapPickerProps {
  /** Current display address. */
  address: string;
  /** Current latitude, optionally represented by an in-progress form string. */
  latitude: number | string;
  /** Current longitude, optionally represented by an in-progress form string. */
  longitude: number | string;
  /** Whether the Owner explicitly confirmed the current address and pin. */
  isConfirmed: boolean;
  /** Updates an unconfirmed address or coordinate selection. */
  onChange: (value: { address: string; latitude: number | string; longitude: number | string }) => void;
  /** Confirms the current valid address and pin for persistence. */
  onConfirm: () => void;
  /** Validation error associated with the location selection. */
  error?: string | undefined;
}

/** Accessible address search, map correction, manual fallback, and explicit location confirmation. */
export function AddressMapPicker({
  address,
  latitude,
  longitude,
  isConfirmed,
  onChange,
  onConfirm,
  error,
}: AddressMapPickerProps) {
  const { search, clear, isSearching, searchError, candidates } = useGeocodingController();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const skipNextSearch = useRef<string | null>(null);
  const searchInputId = useId();
  const candidateListId = useId();
  const longitudeInputId = useId();
  const latitudeInputId = useId();

  useEffect(() => {
    const normalizedAddress = address.trim();
    if (skipNextSearch.current === address) {
      skipNextSearch.current = null;
      clear();
      return;
    }
    if (normalizedAddress.length < 3) {
      clear();
      return;
    }
    const timer = setTimeout(() => {
      void search(normalizedAddress);
    }, 1000);

    return () => clearTimeout(timer);
  }, [address, search, clear]);

  const handleSelectCandidate = (candidate: AddressCandidateDto) => {
    skipNextSearch.current = candidate.displayName;
    clear();
    onChange({
      address: candidate.displayName,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
    });
  };

  const parsedLatitude = Number(latitude);
  const parsedLongitude = Number(longitude);
  const hasValidCoordinates =
    latitude !== "" &&
    longitude !== "" &&
    Number.isFinite(parsedLatitude) &&
    Number.isFinite(parsedLongitude) &&
    parsedLatitude >= -90 &&
    parsedLatitude <= 90 &&
    parsedLongitude >= -180 &&
    parsedLongitude <= 180;

  // Default to Dhaka if invalid
  const mapCenter = hasValidCoordinates
    ? ([parsedLatitude, parsedLongitude] as [number, number])
    : ([23.8103, 90.4125] as [number, number]);

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={searchInputId} className="block text-sm font-medium text-[var(--color-text)]">
          Search address
        </label>
        <div className="relative mt-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search size={18} className="text-[var(--color-text-subtle)]" aria-hidden="true" />
          </div>
          <input
            id={searchInputId}
            type="text"
            className="block w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-2 pl-10 focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
            placeholder="Type an address in Bangladesh..."
            maxLength={200}
            value={address}
            aria-autocomplete="list"
            aria-controls={candidateListId}
            aria-expanded={candidates.length > 0}
            aria-busy={isSearching}
            onChange={(event) => onChange({ address: event.target.value, latitude, longitude })}
          />
        </div>
        {error && (
          <p className="mt-1 text-sm text-[var(--color-error)]" role="alert">
            {error}
          </p>
        )}
      </div>

      {isSearching && <p className="text-sm text-[var(--color-text-subtle)]">Searching...</p>}

      {searchError && (
        <p className="text-sm text-[var(--color-error)]" role="alert">
          {searchError}
        </p>
      )}

      {candidates.length > 0 && (
        <ul
          id={candidateListId}
          aria-label="Address suggestions"
          className="max-h-60 overflow-auto border border-[var(--color-border)] bg-[var(--color-surface)] shadow-md"
        >
          {candidates.map((candidate) => (
            <li key={`${candidate.displayName}:${candidate.latitude}:${candidate.longitude}`}>
              <button
                type="button"
                className="w-full border-b border-[var(--color-border)] p-3 text-left hover:bg-[var(--color-bg)] last:border-0"
                onClick={() => handleSelectCandidate(candidate)}
              >
                {candidate.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="overflow-hidden border border-[var(--color-border)]">
        <MapContainer
          center={mapCenter}
          zoom={hasValidCoordinates ? 16 : 12}
          minZoom={MAP_MIN_ZOOM}
          maxZoom={MAP_MAX_ZOOM}
          scrollWheelZoom={false}
          className="h-64 w-full"
        >
          <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
          <MapCenterObserver center={mapCenter} />
          <MapEventsObserver onChange={(lat, lng) => onChange({ address, latitude: lat, longitude: lng })} />
          {hasValidCoordinates && (
            <Marker
              position={mapCenter}
              draggable
              eventHandlers={{
                dragend(event) {
                  const point = event.target.getLatLng();
                  onChange({ address, latitude: point.lat, longitude: point.lng });
                },
              }}
            />
          )}
        </MapContainer>
      </div>
      <p className="text-xs text-[var(--color-text-subtle)]">
        Click the map or drag the pin to correct the location, then confirm it before saving.
      </p>

      <div>
        <button type="button" onClick={() => setShowAdvanced(!showAdvanced)} className="text-sm underline">
          {showAdvanced ? "Hide advanced coordinates" : "Show advanced coordinates"}
        </button>
        {showAdvanced && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={longitudeInputId} className="block text-sm font-medium text-[var(--color-text)]">
                Longitude
              </label>
              <input
                id={longitudeInputId}
                required
                type="number"
                min="-180"
                max="180"
                step="any"
                value={longitude}
                onChange={(e) => onChange({ address, latitude, longitude: e.target.value })}
                className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-2"
              />
            </div>
            <div>
              <label htmlFor={latitudeInputId} className="block text-sm font-medium text-[var(--color-text)]">
                Latitude
              </label>
              <input
                id={latitudeInputId}
                required
                type="number"
                min="-90"
                max="90"
                step="any"
                value={latitude}
                onChange={(e) => onChange({ address, latitude: e.target.value, longitude })}
                className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-2"
              />
            </div>
          </div>
        )}
      </div>

      <div className="border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
        <button
          type="button"
          disabled={!hasValidCoordinates || address.trim().length < 3 || isConfirmed}
          onClick={onConfirm}
          className="w-full bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isConfirmed ? "Location confirmed" : "Confirm address and pin"}
        </button>
        <p className="mt-2 text-xs text-[var(--color-text-subtle)]" role="status" aria-live="polite">
          {isConfirmed
            ? "This confirmed location will be saved with the listing."
            : "Review the address and pin position. Any change requires confirmation again."}
        </p>
      </div>
    </div>
  );
}

function MapCenterObserver({ center }: { center: [number, number] }) {
  const map = useMap();
  const [lat, lng] = center;
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: false });
  }, [map, lat, lng]);
  return null;
}

function MapEventsObserver({ onChange }: { onChange: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onChange(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}
