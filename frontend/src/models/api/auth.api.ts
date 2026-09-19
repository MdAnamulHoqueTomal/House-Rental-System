/**
 * Authentication API transport functions.
 *
 * These functions are pure transport — no JSX, no navigation, no state, no notifications.
 * Controller hooks compose these with TanStack Query and React Hook Form.
 *
 * @module auth.api
 */

import type { AuthSessionDto, PublicUserDto } from "@rental/contracts";

import { apiRequest, refreshAuthSession } from "./api-client";

/** Input shape for user registration. */
export interface RegisterInput {
  email: string;
  displayName: string;
  password: string;
  role: "HOUSE_OWNER" | "CLIENT";
}

/** Input shape for login. */
export interface LoginInput {
  email: string;
  password: string;
}

/**
 * Registers a new HOUSE_OWNER or CLIENT user.
 * Sends a verification email stub; the user cannot log in until their email is verified.
 *
 * @param input - Registration payload.
 * @returns An object with the new userId and a confirmation message.
 */
export function registerUser(input: RegisterInput): Promise<{ userId: string; message: string }> {
  return apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Authenticates a verified user with email and password.
 * On success the server sets the HttpOnly refresh cookie; this function returns
 * the access token and user data from the response body.
 *
 * @param input - Login credentials.
 * @returns The auth session DTO including access token and public user data.
 */
export function loginUser(input: LoginInput): Promise<AuthSessionDto> {
  return apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Silently refreshes the access token using the HttpOnly refresh cookie.
 * Called on app initialization to restore session state without a login prompt.
 *
 * @returns The new auth session DTO.
 */
export function refreshSession(): Promise<AuthSessionDto> {
  return refreshAuthSession();
}

/**
 * Logs out the current user by revoking the refresh session on the server
 * and clearing the HttpOnly cookie.
 */
export function logoutUser(): Promise<void> {
  return apiRequest("/auth/logout", { method: "POST" });
}

/**
 * Fetches the current authenticated user's safe public data.
 * Used to populate the auth context and user-facing navigation.
 *
 * @returns The current user's public DTO.
 */
export function getCurrentUser(): Promise<PublicUserDto> {
  return apiRequest("/auth/me");
}

/**
 * Submits a raw verification token to confirm the user's email address.
 *
 * @param token - The raw 64-character verification token from the URL.
 * @returns The newly verified user DTO and a success message.
 */
export function verifyEmail(token: string): Promise<{ user: PublicUserDto; message: string }> {
  return apiRequest("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

/**
 * Requests a new verification email for an unverified account.
 *
 * @param email - The email address to send the verification link to.
 * @returns A success message confirming delivery.
 */
export function resendVerificationEmail(email: string): Promise<{ message: string }> {
  return apiRequest("/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}
/**
 * Requests a password reset link for the given email.
 *
 * @param email - The email address to send the reset link to.
 * @returns A success message confirming delivery.
 */
export function forgotPassword(email: string): Promise<{ message: string }> {
  return apiRequest("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/**
 * Consumes a one-time password-reset token and replaces the account password.
 * Successful resets revoke all prior sessions, so the user must log in again.
 *
 * @param token - Raw token from the reset email link.
 * @param password - New account password.
 * @returns A confirmation message.
 */
export function resetPassword(token: string, password: string): Promise<{ message: string }> {
  return apiRequest("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

/**
 * Updates the authenticated user's display name.
 * Email and role are immutable through this endpoint.
 *
 * @param displayName - The new display name (2–120 characters).
 * @returns The updated public user DTO.
 */
export function updateProfile(displayName: string, expectedUpdatedAt: string): Promise<PublicUserDto> {
  return apiRequest("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify({ displayName, expectedUpdatedAt }),
  });
}

/**
 * Sets the authenticated Client's or House Owner's phone number (PATCH /auth/profile/phone).
 *
 * The server normalizes it to E.164. Staff verify it during identity verification; changing it on an approved
 * account sends the account back to unverified.
 *
 * @param phoneNumber - The number as typed; normalized by the caller and again by the server.
 * @param expectedUpdatedAt - The profile's `updatedAt`, used for optimistic concurrency.
 * @returns The updated public user DTO.
 */
export function updatePhoneNumber(phoneNumber: string, expectedUpdatedAt: string): Promise<PublicUserDto> {
  return apiRequest("/auth/profile/phone", {
    method: "PATCH",
    body: JSON.stringify({ phoneNumber, expectedUpdatedAt }),
  });
}
