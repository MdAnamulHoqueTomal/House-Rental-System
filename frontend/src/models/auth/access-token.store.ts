/**
 * In-memory access token store.
 *
 * The access token is kept EXCLUSIVELY in module-level memory.
 * It is NEVER written to localStorage, sessionStorage, IndexedDB, or any cookie.
 *
 * This module is the single source of truth for the client-side access token.
 * All API requests read from this store; the store is populated by the auth
 * controller after a successful login or token refresh.
 *
 * The token is automatically lost on page reload, which triggers a silent
 * refresh from the HttpOnly cookie on the next app initialization.
 *
 * @module access-token.store
 */

/** Module-level token storage — survives between React renders, not page reloads. */
let _token: string | null = null;

/**
 * The access token store — provides get/set/clear operations.
 * Import this anywhere that needs to read or update the token.
 *
 * @example
 * import { accessTokenStore } from "@/models/auth/access-token.store";
 * const token = accessTokenStore.get();
 */
export const accessTokenStore = {
  /**
   * Returns the current access token, or null if the user is not authenticated.
   * @returns The stored access JWT string, or null.
   */
  get: (): string | null => _token,

  /**
   * Stores a new access token received from login or refresh.
   * @param token - The signed access JWT to store.
   */
  set: (token: string): void => {
    _token = token;
  },

  /**
   * Clears the stored access token.
   * Call this on logout or when authentication fails with no retry available.
   */
  clear: (): void => {
    _token = null;
  },
} as const;
