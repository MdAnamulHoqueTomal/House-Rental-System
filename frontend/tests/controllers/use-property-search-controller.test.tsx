import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ searchProperties: vi.fn() }));
vi.mock("../../src/models/api/property.api", () => ({ searchProperties: mocks.searchProperties }));

import {
  normalizeMapBounds,
  usePropertySearchController,
} from "../../src/controllers/properties/use-property-search-controller";

describe("usePropertySearchController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchProperties.mockResolvedValue({
      nextCursor: null,
      properties: [],
      markers: [],
      markerMeta: { cap: 500, truncated: false },
    });
  });

  it("keeps draft filters local until the user applies them", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => usePropertySearchController(), { wrapper });
    await waitFor(() => expect(mocks.searchProperties).toHaveBeenCalledTimes(1));

    act(() => result.current.setFilters((current) => ({ ...current, bedrooms: 2 })));
    expect(result.current.hasUnappliedFilters).toBe(true);
    expect(mocks.searchProperties).toHaveBeenCalledTimes(1);

    act(() => result.current.applyFilters());
    await waitFor(() => expect(mocks.searchProperties).toHaveBeenCalledTimes(2));
    expect(mocks.searchProperties.mock.calls[1]?.[0]).toMatchObject({ bedrooms: 2 });
  });

  it("applies a valid map viewport while preserving applied form filters", async () => {
    const { result } = renderController();
    await waitFor(() => expect(mocks.searchProperties).toHaveBeenCalledTimes(1));
    act(() => result.current.setFilters((current) => ({ ...current, bedrooms: 2 })));
    act(() => result.current.applyFilters());
    await waitFor(() => expect(mocks.searchProperties).toHaveBeenCalledTimes(2));

    let accepted = false;
    act(() => {
      accepted = result.current.applyMapBounds({ west: 90.3, south: 23.7, east: 90.5, north: 23.85 });
    });

    expect(accepted).toBe(true);
    await waitFor(() => expect(mocks.searchProperties).toHaveBeenCalledTimes(3));
    expect(mocks.searchProperties.mock.calls[2]?.[0]).toMatchObject({
      bedrooms: 2,
      west: 90.3,
      south: 23.7,
      east: 90.5,
      north: 23.85,
    });
  });

  it("rejects non-finite, inverted, and oversized map bounds", () => {
    expect(normalizeMapBounds({ west: Number.NaN, south: 23, east: 91, north: 24 })).toBeNull();
    expect(normalizeMapBounds({ west: 91, south: 23, east: 90, north: 24 })).toBeNull();
    expect(normalizeMapBounds({ west: -180, south: -80, east: 180, north: 80 })).toBeNull();
  });

  it("keeps the complete first-page marker projection while card pages advance", async () => {
    const markers = Array.from({ length: 20 }, (_, index) => ({
      id: `marker-${index}`,
      title: `Marker ${index}`,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4, 23.8] },
    }));
    mocks.searchProperties
      .mockResolvedValueOnce({
        properties: [{ id: "card-1" }],
        nextCursor: "next-page",
        markers,
        markerMeta: { cap: 500, truncated: false },
      })
      .mockResolvedValueOnce({
        properties: [{ id: "card-2" }],
        nextCursor: null,
        markers: [],
        markerMeta: { cap: 500, truncated: false },
      });
    const { result } = renderController();
    await waitFor(() => expect(result.current.markers).toHaveLength(20));

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.properties).toHaveLength(2));
    expect(result.current.properties).toEqual([{ id: "card-1" }, { id: "card-2" }]);
    expect(result.current.markers).toEqual(markers);
  });
});

function renderController() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => usePropertySearchController(), { wrapper });
}
