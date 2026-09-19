import { useCallback, useEffect, useRef, useState } from "react";
import type { AddressCandidateDto } from "@rental/contracts";

import { searchAddress } from "../../models/api/geocoding.api";

interface GeocodingError {
  error?: { code?: string };
}

/** Coordinates cancellable address searches and safe fallback feedback for the location picker. */
export function useGeocodingController() {
  const [candidates, setCandidates] = useState<AddressCandidateDto[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const requestRevision = useRef(0);

  const search = useCallback(async (query: string) => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const revision = ++requestRevision.current;
    setIsSearching(true);
    setSearchError(null);
    try {
      const results = await searchAddress(query, controller.signal);
      if (revision === requestRevision.current) setCandidates(results);
    } catch (error) {
      if (controller.signal.aborted || revision !== requestRevision.current) return;
      setCandidates([]);
      setSearchError(getGeocodingErrorMessage(error));
    } finally {
      if (revision === requestRevision.current) {
        activeRequest.current = null;
        setIsSearching(false);
      }
    }
  }, []);

  const clear = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    requestRevision.current += 1;
    setCandidates([]);
    setSearchError(null);
    setIsSearching(false);
  }, []);

  useEffect(() => () => activeRequest.current?.abort(), []);

  return { candidates, isSearching, searchError, search, clear };
}

function getGeocodingErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null ? (error as GeocodingError).error?.code : undefined;
  if (["UNAUTHORIZED", "INVALID_TOKEN", "SESSION_INVALID"].includes(code ?? "")) {
    return "Your session expired. Sign in again, or enter the coordinates manually.";
  }
  if (code === "RATE_LIMIT_EXCEEDED") {
    return "Address search is temporarily busy. Wait a moment, or enter the coordinates manually.";
  }
  return "Address search is unavailable. Place the pin on the map or enter the coordinates manually.";
}
