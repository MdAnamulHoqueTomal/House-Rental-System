import { userPhoneNumberSchema } from "@rental/contracts";
import { z } from "zod";

/** Normalizes an email address to lowercase trimmed form before any lookup or write. */
const normalizeEmail = (email: string) => email.trim().toLowerCase();

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must not exceed 128 characters.");

const oneTimeTokenSchema = z
  .string()
  .length(64, "Token must be exactly 64 characters.")
  .regex(/^[0-9a-f]+$/, "Token must be a valid hex string.");

/**
 * Zod validation schema for new user registration (Zod v4).
 *
 * Rules enforced:
 * - Email is normalized to lowercase before storage or lookup.
 * - Role is restricted to public-facing roles only — ADMIN and SUPER_ADMIN
 *   cannot be self-registered through any public API flow.
 * - Password must be 8–128 characters.
 */
export const registerSchema = z.object({
  email: z.string().email("Please enter a valid email address.").max(320).transform(normalizeEmail),
  displayName: z
    .string()
    .min(2, "Display name must be at least 2 characters.")
    .max(120, "Display name must not exceed 120 characters.")
    .trim(),
  password: passwordSchema,
  role: z.enum(["HOUSE_OWNER", "CLIENT"] as const, {
    message: "Role must be HOUSE_OWNER or CLIENT. Admin accounts are not self-registered.",
  }),
});

/**
 * Zod validation schema for user login (Zod v4).
 * Email is normalized to match the stored lowercase form before lookup.
 */
export const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address.").transform(normalizeEmail),
  password: z.string().min(1, "Password is required.").max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Zod validation schema for email address verification (Zod v4).
 * The token is a 64-character lowercase hex string (32 raw bytes, hex-encoded).
 */
export const verifyEmailSchema = z.object({
  token: oneTimeTokenSchema,
});

/**
 * Zod validation schema for resending a verification email (Zod v4).
 * The email is normalized to lowercase before the service lookup.
 */
export const resendVerificationSchema = z.object({
  email: z.string().email("Please enter a valid email address.").transform(normalizeEmail),
});

/** Requests a password-reset link without exposing whether the email exists. */
export const forgotPasswordSchema = z.object({
  email: z.string().email("Please enter a valid email address.").transform(normalizeEmail),
});

/** Completes a password reset with a one-time token received by email. */
export const resetPasswordSchema = z.object({
  token: oneTimeTokenSchema,
  password: passwordSchema,
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Safe self-service profile update — only display name may be changed.
 * Email, role, and password changes require dedicated security flows.
 */
export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .min(2, "Display name must be at least 2 characters.")
      .max(120, "Display name must not exceed 120 characters.")
      .trim(),
    expectedUpdatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/**
 * Sets a Client's or House Owner's phone number. The value is normalized to E.164 (`01712345678` becomes
 * `+8801712345678`); `expectedUpdatedAt` guards against a concurrent profile change.
 */
export const updatePhoneNumberSchema = z
  .object({
    phoneNumber: userPhoneNumberSchema,
    expectedUpdatedAt: z.string().datetime({ offset: true }),
  })
  .strict();

export type UpdatePhoneNumberInput = z.infer<typeof updatePhoneNumberSchema>;
