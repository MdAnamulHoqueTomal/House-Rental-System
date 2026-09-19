/**
 * Centralized TanStack Query key factory for the application.
 *
 * Using a single factory object ensures keys are consistent across queries,
 * mutations, and cache invalidations. Never use raw string arrays for query keys.
 *
 * @module query-keys
 *
 * @example
 * useQuery({ queryKey: queryKeys.auth.me(), queryFn: getCurrentUser });
 * queryClient.invalidateQueries({ queryKey: queryKeys.auth.all() });
 */
export const queryKeys = {
  auth: {
    /** Invalidates all auth-related queries. */
    all: () => ["auth"] as const,
    /** Current authenticated user data (/auth/me). */
    me: () => ["auth", "me"] as const,
  },
  properties: {
    all: () => ["properties"] as const,
    public: () => ["properties", "public"] as const,
    publicSearch: (filters: object) => ["properties", "public", "search", filters] as const,
    homePreview: (filters: object) => ["properties", "public", "home-preview", filters] as const,
    publicDetail: (propertyId: string) => ["properties", "public", "detail", propertyId] as const,
    mine: () => ["properties", "mine"] as const,
    reviewQueue: () => ["properties", "review-queue"] as const,
    fraudInventory: () => ["properties", "fraud-inventory"] as const,
    flaggedQueue: (page?: number) => ["properties", "flagged-queue", ...(page === undefined ? [] : [page])] as const,
  },
  visits: {
    all: () => ["visits"] as const,
    mine: () => ["visits", "mine"] as const,
    staff: (status?: string) => ["visits", "staff", status ?? "all"] as const,
    assignableAgents: () => ["visits", "assignable-agents"] as const,
    proposals: (visitId: string) => ["visits", visitId, "proposals"] as const,
  },
  deals: {
    all: () => ["deals"] as const,
    mine: () => ["deals", "mine"] as const,
    staff: () => ["deals", "staff"] as const,
  },
  notifications: {
    all: () => ["notifications"] as const,
    mine: () => ["notifications", "mine"] as const,
  },
  dashboard: {
    all: () => ["dashboard"] as const,
    overview: () => ["dashboard", "overview"] as const,
  },
  admins: {
    all: () => ["admin-management"] as const,
    list: () => ["admin-management", "list"] as const,
  },
  agents: {
    all: () => ["agent-management"] as const,
    list: () => ["agent-management", "list"] as const,
  },
  analytics: {
    all: () => ["super-admin-analytics"] as const,
    summary: (range: object, topLimit: number) => ["super-admin-analytics", "summary", range, topLimit] as const,
    bookings: (range: object, page: number, limit: number) =>
      ["super-admin-analytics", "bookings", range, page, limit] as const,
  },
  reports: {
    all: () => ["super-admin-reports"] as const,
    list: (reportType: string, range: object, page: number, limit: number) =>
      ["super-admin-reports", "list", reportType, range, page, limit] as const,
  },
} as const;
