import { createHash, createHmac, randomBytes } from "node:crypto";

const REFRESH_TOKEN_VERSION = "v1";

/**
 * Generates a cryptographically random opaque token encoded as a lowercase hex string.
 *
 * @param bytes - Number of random bytes. Defaults to 32 (256 bits of entropy).
 * @returns A lowercase hex string of length `bytes * 2`.
 */
export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

/**
 * Produces a SHA-256 hex digest of a raw token string for safe database storage.
 * Only the digest is persisted; the raw token travels exclusively in HttpOnly cookies.
 *
 * @param token - The raw opaque token to hash.
 * @returns A 64-character hex string (SHA-256 digest).
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Produces a SHA-256 hex digest of an identifier (IP address, user-agent string, etc.)
 * for safe, non-reversible storage in audit and session records.
 *
 * @param value - The raw identifier string to hash.
 * @returns A 64-character hex string (SHA-256 digest).
 */
export function hashIdentifier(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Generates the non-secret nonce used to derive a recoverable rotating refresh credential.
 *
 * The nonce may be stored with the session because possession of it is insufficient to
 * construct the credential without the separately managed refresh-token secret.
 *
 * @returns A 64-character random hexadecimal nonce.
 */
export function generateRefreshTokenNonce(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Derives an opaque refresh credential from a session ID, random nonce, and server secret.
 *
 * Deterministic derivation lets the server return the same replacement credential for a
 * narrowly bounded duplicate refresh without storing a raw refresh token. The credential
 * remains unforgeable unless both the database nonce and server-side secret are compromised.
 *
 * @param sessionId - MongoDB session identifier bound into the credential.
 * @param nonce - Random per-session nonce stored as a hidden model field.
 * @param secret - Server-only refresh-token secret.
 * @returns A versioned opaque credential suitable for an HttpOnly cookie.
 */
export function deriveRefreshToken(sessionId: string, nonce: string, secret: string): string {
  const payload = `${REFRESH_TOKEN_VERSION}.${sessionId}.${nonce}`;
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}
