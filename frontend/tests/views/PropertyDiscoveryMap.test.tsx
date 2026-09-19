import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { MAP_ATTRIBUTION, MAP_TILE_URL } from "../../src/config/map";
import type { PublicPropertyMarker } from "../../src/models/api/property.api";
import { PropertyDiscoveryMap } from "../../src/views/components/properties/PropertyDiscoveryMap";

const leaflet = vi.hoisted(() => ({
  handlers: null as null | {
    moveend: (event: {
      target: {
        getBounds: () => {
          getWest: () => number;
          getSouth: () => number;
          getEast: () => number;
          getNorth: () => number;
        };
      };
    }) => void;
  },
  panTo: vi.fn(),
  tileLayerProps: null as null | { attribution: string; url: string },
}));

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: (props: { attribution: string; url: string }) => {
    leaflet.tileLayerProps = props;
    return <div data-testid="tile-layer" />;
  },
  CircleMarker: ({
    center,
    children,
    eventHandlers,
  }: {
    center: [number, number];
    children: ReactNode;
    eventHandlers: { click: () => void };
  }) => (
    <button
      type="button"
      data-testid="property-marker"
      data-center={JSON.stringify(center)}
      onClick={eventHandlers.click}
    >
      {children}
    </button>
  ),
  Popup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useMap: () => ({ panTo: leaflet.panTo }),
  useMapEvents: (handlers: typeof leaflet.handlers) => {
    leaflet.handlers = handlers;
    return null;
  },
}));

describe("PropertyDiscoveryMap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leaflet.handlers = null;
    leaflet.tileLayerProps = null;
  });
  afterEach(cleanup);

  it("uses the approved tile configuration, maps valid coordinates, and keeps every property accessible", () => {
    const onSelectProperty = vi.fn();
    renderMap({ onSelectProperty, selectedPropertyId: validProperty.id });

    expect(leaflet.tileLayerProps).toEqual({ attribution: MAP_ATTRIBUTION, url: MAP_TILE_URL });
    expect(screen.getAllByTestId("property-marker")).toHaveLength(1);
    expect(screen.getByTestId("property-marker")).toHaveAttribute("data-center", "[23.8,90.4]");
    expect(leaflet.panTo).toHaveBeenCalledWith([23.8, 90.4], { animate: false });

    fireEvent.click(screen.getByTestId("property-marker"));
    expect(onSelectProperty).toHaveBeenCalledWith(validProperty.id);
    expect(screen.getByRole("list", { name: "Accessible map property locations" })).toHaveTextContent(
      "Invalid location home, Outside Dhaka, location unavailable",
    );
  });

  it("reports accepted and rejected map viewport changes without requesting tiles in the test", () => {
    const onBoundsChange = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    renderMap({ onBoundsChange });
    const event = {
      target: {
        getBounds: () => ({ getWest: () => 90.3, getSouth: () => 23.7, getEast: () => 90.5, getNorth: () => 23.85 }),
      },
    };

    act(() => leaflet.handlers?.moveend(event));
    expect(onBoundsChange).toHaveBeenCalledWith({ west: 90.3, south: 23.7, east: 90.5, north: 23.85 });
    expect(screen.getByRole("status")).toHaveTextContent("Map area applied");

    act(() => leaflet.handlers?.moveend(event));
    expect(screen.getByRole("status")).toHaveTextContent("Zoom in to search this area");
  });

  it("keeps the map available for zero results and explains dense-area truncation", () => {
    const { rerender } = renderMap({ properties: [] });

    expect(screen.getByTestId("leaflet-map")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("map remains available");

    rerender(
      <MemoryRouter>
        <PropertyDiscoveryMap
          properties={[validProperty]}
          bounds={{ west: 90.25, south: 23.65, east: 90.55, north: 23.9 }}
          selectedPropertyId={null}
          onSelectProperty={vi.fn()}
          onBoundsChange={vi.fn(() => true)}
          markerMeta={{ cap: 500, truncated: true }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("500-marker safety limit");
  });
});

const validProperty = propertyFixture("valid-property", "Mapped home", [90.4, 23.8]);
const invalidProperty = propertyFixture("invalid-property", "Invalid location home", [181, 23.8], "Outside Dhaka");

function renderMap({
  onBoundsChange = vi.fn(() => true),
  onSelectProperty = vi.fn(),
  selectedPropertyId = null,
  properties = [validProperty, invalidProperty],
}: {
  onBoundsChange?: (bounds: { west: number; south: number; east: number; north: number }) => boolean;
  onSelectProperty?: (propertyId: string) => void;
  selectedPropertyId?: string | null;
  properties?: PublicPropertyMarker[];
} = {}) {
  return render(
    <MemoryRouter>
      <PropertyDiscoveryMap
        properties={properties}
        bounds={{ west: 90.25, south: 23.65, east: 90.55, north: 23.9 }}
        selectedPropertyId={selectedPropertyId}
        onSelectProperty={onSelectProperty}
        onBoundsChange={onBoundsChange}
      />
    </MemoryRouter>,
  );
}

function propertyFixture(
  id: string,
  title: string,
  coordinates: [number, number],
  address = "Dhaka",
): PublicPropertyMarker {
  return {
    id,
    title,
    address,
    location: { type: "Point", coordinates },
  };
}
