import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router-dom";

import { router } from "./router";
import { requestRetryDelay, shouldRetryRequest } from "../models/api/api-client";

/** TanStack Query client — shared across the entire application. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 5 * 60_000,
      retry: shouldRetryRequest,
      retryDelay: requestRetryDelay,
      staleTime: 30_000,
    },
    mutations: { retry: false },
  },
});

/**
 * Root application providers.
 *
 * Composition order (outer → inner):
 * 1. QueryClientProvider — TanStack Query cache
 * 2. RouterProvider — React Router (must wrap anything that calls useNavigate)
 *
 * Auth context (useAuthController) calls useNavigate, so it MUST be initialised
 * inside the router tree — not as a wrapper around RouterProvider.
 * AuthContext is therefore provided by the root layout component (`RootLayout`)
 * which lives inside the router tree.
 *
 * Add new global providers here; never add business logic.
 */
export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
