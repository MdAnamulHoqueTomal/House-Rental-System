import { z } from "zod";

/** Normalizes an email address to lowercase trimmed form before any lookup. */
const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Zod validation schema for the mobile login endpoint.
 *
 * Architecturally independent from {@link loginSchema} in auth.validator.ts.
 * These are separate API contracts. If the web login contract ever adds
 * browser-specific requirements (captchaToken, fingerprint, etc.), mobile
 * login must NOT automatically inherit them.
 *
 * Current rules are intentionally identical to loginSchema.
 */
export const mobileLoginSchema = z
  .object({
    email: z.string().email("Please enter a valid email address.").transform(normalizeEmail),
    password: z.string().min(1, "Password is required.").max(128),
  })
  .strict();

/**
 * Zod validation schema for the mobile refresh and mobile logout endpoints.
 *
 * The `refreshToken` field must be a non-empty string. Empty strings are rejected
 * at the HTTP layer so the service never receives a trivially invalid token.
 *
 * Note: unknown token strings that satisfy `min(1)` are handled idempotently
 * by the service — the endpoint returns 200 without leaking session existence.
 */
export const mobileTokenBodySchema = z
  .object({
    refreshToken: z.string().min(1, "refreshToken is required."),
  })
  .strict();

export type MobileLoginInput = z.infer<typeof mobileLoginSchema>;
export type MobileTokenBodyInput = z.infer<typeof mobileTokenBodySchema>;
