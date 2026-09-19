import type { AddressCandidateDto } from "@rental/contracts";

import { apiRequest } from "./api-client";

/** Searches for bounded property-address candidates through the authenticated backend gateway. */
export async function searchAddress(query: string, signal: AbortSignal | null = null) {
  if (!query.trim()) {
    return [];
  }

  const searchParams = new URLSearchParams();
  searchParams.set("address", query);

  const response = await apiRequest<{ candidates: AddressCandidateDto[] }>(
    `/properties/geocode?${searchParams.toString()}`,
    {
      signal,
    },
  );
  return response.candidates;
}
