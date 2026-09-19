/**
 * Authentication presenter functions.
 *
 * Maps raw domain objects from service/repository results into safe DTO shapes.
 * Presenters MUST NOT import from models, repositories, or services.
 * They operate on plain data objects passed in from the controller.
 *
 * @module auth.view
 */

import type { AdminPermission, AuthSessionDto, MobileAuthSessionDto, PublicUserDto } from "@rental/contracts";

/**
 * The minimum shape a user object must have for presentation.
 * Typed as a plain interface — no Mongoose document coupling.
 */
interface PresentableUser {
  _id: unknown;
  email: string;
  displayName: string;
  role: import("@rental/contracts").UserRole;
  status: import("@rental/contracts").UserStatus;
  emailVerifiedAt: Date | null;
  verificationStatus: import("@rental/contracts").VerificationStatus | null;
  phoneNumber?: string | null;
  phoneVerifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Presents a safe authentication session response for login and refresh endpoints.
 *
 * Exposes only public user fields, the signed access token, and its expiry.
 * Never exposes: passwordHash, tokenHash, suspensionReason, or session internals.
 *
 * @param user        - The user domain object from the database.
 * @param accessToken - The signed 15-minute access JWT.
 * @param expiresAt   - The refresh session's absolute expiry date.
 * @returns A type-safe {@link AuthSessionDto} safe for client consumption.
 */
export function presentAuthSession(
  user: PresentableUser,
  accessToken: string,
  expiresAt: Date,
  permissions: AdminPermission[] = [],
): AuthSessionDto {
  return {
    user: presentPublicUser(user, permissions),
    tokens: {
      accessToken,
      expiresAt: expiresAt.toISOString(),
    },
  };
}

/**
 * Presents only safe, public user fields.
 * Used for the /auth/me endpoint and embedded inside auth session responses.
 *
 * @param user - The user domain object from the database.
 * @returns A type-safe {@link PublicUserDto}.
 */
export function presentPublicUser(user: PresentableUser, permissions: AdminPermission[] = []): PublicUserDto {
  return {
    id: String(user._id),
    email: user.email,
    name: user.displayName,
    role: user.role,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    verificationStatus: user.verificationStatus ?? null,
    phoneNumber: user.phoneNumber ?? null,
    phoneVerifiedAt: user.phoneVerifiedAt ? user.phoneVerifiedAt.toISOString() : null,
    permissions,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

/**
 * Presents a safe mobile authentication session response for mobile login and refresh.
 *
 * Unlike {@link presentAuthSession}, this includes the raw `refreshToken` in the
 * response body because the mobile client must store it in the platform secure store.
 * Never exposes: passwordHash, tokenHash, suspensionReason, or session internals.
 *
 * @param user         - The user domain object from the database.
 * @param accessToken  - The signed 15-minute access JWT.
 * @param refreshToken - The raw opaque refresh token — mobile client must store securely.
 * @param expiresAt    - The refresh session's absolute expiry date.
 * @returns A type-safe {@link MobileAuthSessionDto} safe for mobile client consumption.
 */
export function presentMobileAuthSession(
  user: PresentableUser,
  accessToken: string,
  refreshToken: string,
  expiresAt: Date,
  permissions: AdminPermission[] = [],
): MobileAuthSessionDto {
  return {
    user: presentPublicUser(user, permissions),
    tokens: {
      accessToken,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
    },
  };
}
