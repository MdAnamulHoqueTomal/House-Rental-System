import { createContext, useContext } from "react";
import type { AuthControllerState } from "../controllers/auth/use-auth-controller";

/**
 * React context that distributes authentication state to all child components.
 * Populated by AppProviders using useAuthController.
 *
 * @internal Use the `useAuthContext` hook to access this from components.
 */
export const AuthContext = createContext<AuthControllerState | null>(null);

/**
 * Reads the current authentication state from the nearest AuthContext provider.
 * Must be called inside a component tree wrapped by AppProviders.
 *
 * @throws If called outside of the AuthContext provider.
 * @returns The current {@link AuthControllerState}.
 */
export function useAuthContext(): AuthControllerState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthContext must be used inside AuthContext.Provider");
  return ctx;
}
