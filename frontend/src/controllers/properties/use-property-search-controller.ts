import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";

import {
  searchProperties,
  type PropertySearchFilters,
  type PublicProperty,
  type PublicPropertyMarker,
} from "../../models/api/property.api";
import { queryKeys } from "../../models/query-keys";

const DHAKA_BOUNDS = { west: 90.25, south: 23.65, east: 90.55, north: 23.9 };
const MAX_PUBLIC_PROPERTY_SEARCH_AREA_KM2 = 10_000;

export interface PropertyMapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export type PropertySearchResult = PublicProperty;
export type PropertyMapMarker = PublicPropertyMarker;

/** Owns public property filter state and safe API query lifecycle. */
export function usePropertySearchController() {
  const [filters, setAppliedFilters] = useState<Omit<PropertySearchFilters, "cursor">>({ ...DHAKA_BOUNDS, limit: 12 });
  const [draftFilters, setFilters] = useState<Omit<PropertySearchFilters, "cursor">>(filters);
  const query = useInfiniteQuery({
    queryKey: queryKeys.properties.publicSearch(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      searchProperties({ ...filters, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const properties = query.data?.pages.flatMap((page) => page.properties) ?? [];
  const markers = query.data?.pages[0]?.markers ?? [];
  const markerMeta = query.data?.pages[0]?.markerMeta ?? { cap: 500, truncated: false };
  const hasUnappliedFilters = JSON.stringify(draftFilters) !== JSON.stringify(filters);

  function applyFilters() {
    if (hasUnappliedFilters) setAppliedFilters({ ...draftFilters });
    else void query.refetch();
  }

  function applyMapBounds(candidate: PropertyMapBounds) {
    const bounds = normalizeMapBounds(candidate);
    if (!bounds) return false;
    setAppliedFilters((current) => ({ ...current, ...bounds }));
    setFilters((current) => ({ ...current, ...bounds }));
    return true;
  }

  return {
    filters: draftFilters,
    setFilters,
    properties,
    markers,
    markerMeta,
    applyFilters,
    applyMapBounds,
    hasUnappliedFilters,
    isRefreshing: query.isFetching && !query.isLoading && !query.isFetchingNextPage,
    ...query,
  };
}

/** Mirrors backend bounds constraints so invalid/oversized map views never trigger API requests. */
export function normalizeMapBounds(candidate: PropertyMapBounds): PropertyMapBounds | null {
  const values = [candidate.west, candidate.south, candidate.east, candidate.north];
  if (!values.every(Number.isFinite)) return null;
  const bounds = {
    west: Math.max(-180, Math.min(180, candidate.west)),
    south: Math.max(-90, Math.min(90, candidate.south)),
    east: Math.max(-180, Math.min(180, candidate.east)),
    north: Math.max(-90, Math.min(90, candidate.north)),
  };
  if (bounds.west >= bounds.east || bounds.south >= bounds.north) return null;

  const middleLatitudeRadians = ((bounds.south + bounds.north) / 2) * (Math.PI / 180);
  const heightKm = (bounds.north - bounds.south) * 110.574;
  const widthKm = (bounds.east - bounds.west) * 111.32 * Math.cos(middleLatitudeRadians);
  return Math.abs(widthKm * heightKm) <= MAX_PUBLIC_PROPERTY_SEARCH_AREA_KM2 ? bounds : null;
}
