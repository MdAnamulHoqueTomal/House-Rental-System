import {
  USER_ROLES,
  USER_STATUSES,
  VERIFICATION_STATUSES,
  type UserRole,
  type UserStatus,
  type VerificationStatus,
} from "@rental/contracts";
import { Schema } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface User extends AuditTimestamps {
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  verificationStatus: VerificationStatus | null;
  /** E.164 phone number of a Client or House Owner. Changing it clears `phoneVerifiedAt`. */
  phoneNumber: string | null;
  /** Set only when staff confirmed this exact number while approving an identity verification case. */
  phoneVerifiedAt: Date | null;
  suspensionReason: string | null;
  /**
   * SHA-256 hash of the raw email verification token.
   * Only the hash is stored; the raw token travels in the email link only.
   * Cleared after successful verification.
   * @private Selected only when explicitly needed for verification.
   */
  emailVerificationTokenHash: string | null;
  /**
   * Absolute expiry of the email verification token (24-hour window).
   * A token past this date is rejected even if the hash matches.
   */
  emailVerificationTokenExpiresAt: Date | null;
  /**
   * SHA-256 hash of the raw password-reset token.
   * The raw token is sent only in the reset email and is cleared after use.
   * @private Selected only while completing a password reset.
   */
  passwordResetTokenHash: string | null;
  /** Absolute expiry of the one-time password-reset token (one-hour window). */
  passwordResetTokenExpiresAt: Date | null;
  /** SHA-256 hash and expiry for one-time Super Admin-issued Admin invitations. */
  adminInvitationTokenHash: string | null;
  adminInvitationExpiresAt: Date | null;
}

const userSchema = new Schema<User>(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 320,
    },
    displayName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    role: { type: String, required: true, enum: USER_ROLES },
    status: { type: String, required: true, enum: USER_STATUSES, default: "ACTIVE" },
    passwordHash: { type: String, required: true, select: false },
    emailVerifiedAt: { type: Date, default: null },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: null },
    phoneNumber: { type: String, trim: true, match: /^\+[1-9]\d{7,14}$/, default: null },
    phoneVerifiedAt: { type: Date, default: null },
    suspensionReason: { type: String, trim: true, maxlength: 500, default: null, select: false },
    // ── Email verification token fields ─────────────────────────────────────────
    // The raw token travels in the email link only; only the SHA-256 hash is stored.
    // Both fields are cleared after a successful verification to minimise exposure.
    emailVerificationTokenHash: { type: String, default: null, select: false },
    emailVerificationTokenExpiresAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetTokenExpiresAt: { type: Date, default: null },
    adminInvitationTokenHash: { type: String, default: null, select: false },
    adminInvitationExpiresAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

userSchema.index({ email: 1 }, { name: "uq_users_email", unique: true });
userSchema.index({ role: 1, status: 1 }, { name: "idx_users_role_status" });
/** Supports Super Admin analytics new-users-by-role-in-range aggregation. */
userSchema.index({ role: 1, createdAt: 1 }, { name: "idx_users_role_created" });
userSchema.index({ passwordResetTokenHash: 1 }, { name: "idx_users_password_reset_token", sparse: true });
userSchema.index({ adminInvitationTokenHash: 1 }, { name: "idx_users_admin_invitation_token", sparse: true });

export const UserModel = getOrCreateModel("User", userSchema);
