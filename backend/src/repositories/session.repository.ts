import type { Types } from "mongoose";

import { SessionModel } from "../models/Session.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateSessionInput {
  _id?: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  tokenNonce?: string;
  familyId: string;
  expiresAt: Date;
  ipHash: string;
  userAgentSummary: string;
}

export async function createSession(input: CreateSessionInput, options: RepositoryWriteOptions = {}) {
  const session = new SessionModel(input);
  await session.save(sessionOption(options));
  return session;
}

export function findActiveSessionByTokenHash(tokenHash: string) {
  return SessionModel.findOne({
    tokenHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .select("+tokenHash")
    .exec();
}

/** Loads an active session by the ID embedded in a short-lived access token. */
export function findActiveSessionById(sessionId: Types.ObjectId, userId: Types.ObjectId) {
  return SessionModel.findOne({ _id: sessionId, userId, revokedAt: null, expiresAt: { $gt: new Date() } })
    .lean()
    .exec();
}

export function listUserSessionFamily(userId: Types.ObjectId, familyId: string) {
  return SessionModel.find({ userId, familyId }).sort({ createdAt: 1 }).lean().exec();
}

export function revokeSessionFamily(
  userId: Types.ObjectId,
  familyId: string,
  revokedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return SessionModel.updateMany(
    { userId, familyId, revokedAt: null },
    { $set: { revokedAt } },
    sessionOption(options),
  ).exec();
}

export function rotateSession(
  sessionId: Types.ObjectId,
  replacementSessionId: Types.ObjectId,
  revokedAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return SessionModel.findOneAndUpdate(
    { _id: sessionId, revokedAt: null },
    { $set: { replacedBySessionId: replacementSessionId, revokedAt } },
    { ...sessionOption(options), returnDocument: "after" },
  ).exec();
}

/**
 * Finds any session by token hash regardless of revocation or expiry status.
 * Used during refresh to detect replay of an already-revoked/replaced token.
 *
 * @param tokenHash - SHA-256 hash of the raw refresh token.
 */
export function findSessionByTokenHash(tokenHash: string) {
  return SessionModel.findOne({ tokenHash }).select("+tokenHash").lean().exec();
}

/**
 * Loads an active replacement session with the hidden fields needed to reconstruct
 * and validate its refresh credential during the bounded duplicate-request window.
 */
export function findRecoverableReplacementSession(sessionId: Types.ObjectId) {
  return SessionModel.findOne({ _id: sessionId, revokedAt: null, expiresAt: { $gt: new Date() } })
    .select("+tokenHash +tokenNonce +ipHash")
    .lean()
    .exec();
}

/**
 * Revokes all active, non-expired sessions for a user across every session family.
 * Must be called after any status change (ban, suspension, role revocation).
 *
 * @param userId    - The user whose sessions should be revoked.
 * @param revokedAt - Revocation timestamp to record.
 * @param options   - Optional Mongoose session for transaction inclusion.
 */
export function revokeAllUserSessions(userId: Types.ObjectId, revokedAt: Date, options: RepositoryWriteOptions = {}) {
  return SessionModel.updateMany(
    { userId, revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { revokedAt } },
    sessionOption(options),
  ).exec();
}
