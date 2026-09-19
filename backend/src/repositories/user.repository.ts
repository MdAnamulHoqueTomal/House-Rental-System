import type { UserRole, UserStatus, VerificationStatus } from "@rental/contracts";
import type { Types } from "mongoose";

import { UserModel } from "../models/User.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateUserInput {
  email: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  status?: UserStatus;
  emailVerifiedAt?: Date | null;
  verificationStatus?: VerificationStatus | null;
  /** SHA-256 hash of the raw email verification token. Stored hashed only. */
  emailVerificationTokenHash?: string | null;
  /** Absolute expiry of the email verification token (24-hour window). */
  emailVerificationTokenExpiresAt?: Date | null;
  /** SHA-256 hash of the raw password-reset token. Stored hashed only. */
  passwordResetTokenHash?: string | null;
  /** Absolute expiry of the password-reset token (one-hour window). */
  passwordResetTokenExpiresAt?: Date | null;
  adminInvitationTokenHash?: string | null;
  adminInvitationExpiresAt?: Date | null;
}

export async function createUser(input: CreateUserInput, options: RepositoryWriteOptions = {}) {
  const user = new UserModel(input);
  await user.save(sessionOption(options));
  return user;
}

export function findUserById(userId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return UserModel.findById(userId, null, sessionOption(options)).lean().exec();
}

/** Loads the minimal applicant identity fields required by an authorized verification reviewer. */
export function findUsersByIds(userIds: Types.ObjectId[]) {
  return UserModel.find({ _id: { $in: userIds } })
    .select("_id displayName email role")
    .lean()
    .exec();
}

export function findUserByEmail(email: string) {
  return UserModel.findOne({ email: email.trim().toLowerCase() }).lean().exec();
}

export function findUserWithPasswordByEmail(email: string) {
  return UserModel.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash").exec();
}

export function listUsersByStatus(status: UserStatus, limit = 50) {
  return UserModel.find({ status }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}

/** Lists bounded Admin identities for the Super Admin management surface. */
export function listAdminUsers(limit = 100) {
  return UserModel.find({ role: "ADMIN" }).sort({ createdAt: -1, _id: -1 }).limit(Math.min(limit, 100)).lean().exec();
}

/** Loads the hidden one-time invitation hash needed by the public acceptance command. */
export function findUserByAdminInvitationTokenHash(tokenHash: string) {
  return UserModel.findOne({ adminInvitationTokenHash: tokenHash }).select("+adminInvitationTokenHash").exec();
}

/** Reissues an invitation only for an existing deactivated Admin. */
export function renewAdminInvitation(
  userId: Types.ObjectId,
  displayName: string,
  tokenHash: string,
  expiresAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId, role: "ADMIN", status: "DEACTIVATED" },
    {
      $set: {
        displayName,
        adminInvitationTokenHash: tokenHash,
        adminInvitationExpiresAt: expiresAt,
        emailVerifiedAt: null,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Atomically consumes an unexpired Admin invitation and activates the account. */
export function acceptAdminInvitation(
  userId: Types.ObjectId,
  tokenHash: string,
  passwordHash: string,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      role: "ADMIN",
      status: "DEACTIVATED",
      adminInvitationTokenHash: tokenHash,
      adminInvitationExpiresAt: { $gt: now },
    },
    {
      $set: {
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: now,
        adminInvitationTokenHash: null,
        adminInvitationExpiresAt: null,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Finds a user by their email verification token hash.
 * Explicitly selects the hidden token fields required for validation.
 *
 * @param tokenHash - The SHA-256 hash of the raw verification token.
 * @returns The user document with token fields included, or null.
 */
export function findUserByVerificationTokenHash(tokenHash: string) {
  return UserModel.findOne({ emailVerificationTokenHash: tokenHash }).select("+emailVerificationTokenHash").exec();
}

/**
 * Marks a user's email as verified and clears the one-time token fields.
 * Called only after the token hash and expiry have been validated in the service.
 *
 * @param userId - The ObjectId of the user to verify.
 * @returns The updated user document.
 */
export function markEmailVerified(userId: Types.ObjectId, tokenHash?: string, now = new Date()) {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      ...(tokenHash
        ? {
            emailVerifiedAt: null,
            emailVerificationTokenHash: tokenHash,
            emailVerificationTokenExpiresAt: { $gt: now },
          }
        : {}),
    },
    {
      $set: {
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationTokenExpiresAt: null,
      },
    },
    { returnDocument: "after" },
  )
    .lean()
    .exec();
}

/**
 * Stores a fresh email verification token hash and expiry on a user document.
 * Used when a user requests a new verification email.
 *
 * @param userId    - The target user's ObjectId.
 * @param tokenHash - The SHA-256 hash of the newly generated raw token.
 * @param expiresAt - The absolute expiry of the new token.
 */
export function updateVerificationToken(userId: Types.ObjectId, tokenHash: string, expiresAt: Date) {
  return UserModel.findByIdAndUpdate(
    userId,
    { $set: { emailVerificationTokenHash: tokenHash, emailVerificationTokenExpiresAt: expiresAt } },
    { returnDocument: "after" },
  )
    .lean()
    .exec();
}

/**
 * Finds a user by a password-reset token hash, including the normally hidden hash.
 *
 * @param tokenHash - SHA-256 hash of the raw token from the reset link.
 * @returns The matching user document, or null when the token is unknown.
 */
export function findUserByPasswordResetTokenHash(tokenHash: string) {
  return UserModel.findOne({ passwordResetTokenHash: tokenHash }).select("+passwordResetTokenHash").exec();
}

/**
 * Replaces any prior password-reset token with a fresh one-time token.
 *
 * @param userId - The user receiving the reset link.
 * @param tokenHash - SHA-256 hash of the new raw token.
 * @param expiresAt - Absolute expiry for the new token.
 */
export function updatePasswordResetToken(userId: Types.ObjectId, tokenHash: string, expiresAt: Date) {
  return UserModel.findByIdAndUpdate(
    userId,
    { $set: { passwordResetTokenHash: tokenHash, passwordResetTokenExpiresAt: expiresAt } },
    { returnDocument: "after" },
  )
    .lean()
    .exec();
}

/**
 * Atomically changes a password and consumes the exact reset token that authorized it.
 * The token hash and expiry in the query make concurrent/replayed reset attempts fail.
 *
 * @param userId - Expected token owner.
 * @param tokenHash - SHA-256 hash of the submitted raw token.
 * @param passwordHash - New bcrypt password hash.
 * @param now - Current time used to reject expired tokens atomically.
 * @param options - Optional transaction session.
 * @returns The updated user document, or null if the token was invalid, expired, or already consumed.
 */
export function resetPasswordUsingToken(
  userId: Types.ObjectId,
  tokenHash: string,
  passwordHash: string,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      passwordResetTokenHash: tokenHash,
      passwordResetTokenExpiresAt: { $gt: now },
    },
    {
      $set: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetTokenExpiresAt: null,
      },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function updateUserStatus(
  userId: Types.ObjectId,
  status: UserStatus,
  suspensionReason: string | null = null,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId },
    { $set: { status, suspensionReason } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/** Deactivates only a currently active Admin so concurrent commands cannot both succeed. */
export function deactivateActiveAdmin(
  userId: Types.ObjectId,
  suspensionReason: string,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId, role: "ADMIN", status: "ACTIVE" },
    { $set: { status: "DEACTIVATED", suspensionReason } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Updates the platform verification state derived from a reviewed verification case.
 * `phoneVerifiedAt` is set only when staff confirmed the phone number that is still on the account.
 */
export function updateUserVerificationStatus(
  userId: Types.ObjectId,
  verificationStatus: VerificationStatus,
  options: RepositoryWriteOptions & { phoneVerifiedAt?: Date } = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId, role: { $in: ["HOUSE_OWNER", "CLIENT"] }, status: "ACTIVE" },
    { $set: { verificationStatus, ...(options.phoneVerifiedAt ? { phoneVerifiedAt: options.phoneVerifiedAt } : {}) } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

/**
 * Hard-deletes a user from the database.
 * Extremely destructive. Used only for rolling back failed registrations.
 */
export function deleteUserById(userId: Types.ObjectId) {
  return UserModel.findByIdAndDelete(userId).exec();
}

/**
 * Updates the display name of an active user account.
 * Only modifies displayName; email, role, and password are immutable through this path.
 *
 * @param userId - The target user's ObjectId.
 * @param displayName - The new display name (validated by the caller).
 * @returns The updated lean user document, or null if the user was not found.
 */
export function updateUserDisplayName(
  userId: Types.ObjectId,
  displayName: string,
  expectedUpdatedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId, status: "ACTIVE", updatedAt: expectedUpdatedAt },
    { $set: { displayName: displayName.trim() } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/**
 * Sets a Client's or House Owner's phone number.
 *
 * The number becomes unverified, and `verificationStatus` is replaced by the supplied value so an approved account
 * must be re-reviewed against its new number. `updatedAt` is the optimistic-concurrency token.
 */
export function updateUserPhoneNumber(
  userId: Types.ObjectId,
  phoneNumber: string,
  verificationStatus: VerificationStatus | null,
  expectedUpdatedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return UserModel.findOneAndUpdate(
    { _id: userId, role: { $in: ["HOUSE_OWNER", "CLIENT"] }, status: "ACTIVE", updatedAt: expectedUpdatedAt },
    { $set: { phoneNumber, phoneVerifiedAt: null, verificationStatus } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  )
    .lean()
    .exec();
}

/**
 * Conflict-checks the phone number inside a transaction without changing it or `updatedAt`.
 *
 * Both a phone change and a verification submission write this User, so MongoDB serializes them: a submission can
 * never snapshot a number that a concurrent change is replacing.
 */
export function lockUserPhoneNumber(userId: Types.ObjectId, phoneNumber: string, options: RepositoryWriteOptions = {}) {
  return UserModel.updateOne(
    { _id: userId, phoneNumber },
    { $set: { phoneNumber } },
    { ...sessionOption(options), timestamps: false },
  ).exec();
}
