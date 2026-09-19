import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { searchProperties, type PublicProperty } from "../../models/api/property.api";
import { getHomeContent } from "../../models/home/home.model";
import { queryKeys } from "../../models/query-keys";

const HOME_LISTING_FILTERS = {
  west: 90.25,
  south: 23.65,
  east: 90.55,
  north: 23.9,
  limit: 12,
} as const;
const HOME_LISTING_LIMIT = 5;

export type HomeProperty = PublicProperty;

export function useHomeController() {
  const content = getHomeContent();
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const listingsQuery = useQuery({
    queryKey: queryKeys.properties.homePreview(HOME_LISTING_FILTERS),
    queryFn: ({ signal }) => searchProperties(HOME_LISTING_FILTERS, signal),
    select: (response) =>
      response.properties.filter((property) => property.availability === "AVAILABLE").slice(0, HOME_LISTING_LIMIT),
    staleTime: 60_000,
  });

  function toggleFaq(index: number) {
    setOpenFaqIndex((current) => (current === index ? null : index));
  }

  return {
    ...content,
    properties: listingsQuery.data ?? [],
    isPropertiesLoading: listingsQuery.isLoading,
    isPropertiesError: listingsQuery.isError,
    retryProperties: () => void listingsQuery.refetch(),
    openFaqIndex,
    toggleFaq,
  };
}
