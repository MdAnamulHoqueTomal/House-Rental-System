/**
 * One-off migration for the removal of Super Admin MFA / step-up.
 *
 *   npx tsx scripts/migrate-remove-mfa.ts            # dry run: reports what would change, writes nothing
 *   npx tsx scripts/migrate-remove-mfa.ts --apply    # performs the changes
 *
 * What it does (idempotent — safe to run twice):
 *  1. Users: unsets the stored TOTP secrets, pending enrollment, recovery-code hashes and `mfaEnabledAt`.
 *  2. Sessions: unsets the obsolete `mfaStepUpUntil` step-up window.
 *  3. Drops the obsolete `idx_users_mfa_enrollment_expiry` index.
 *
 * Secrets are deleted, not archived: nothing reads them any more, so keeping them would only be a liability.
 */
try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    throw error;
  }
}

const { env } = await import("../src/config/env");

const apply = process.argv.includes("--apply");
const productionApproved =
  env.nodeEnv === "production" &&
  process.env.ALLOW_PRODUCTION_MIGRATION === "true" &&
  process.env.MIGRATION_DATABASE === env.mongodbDb;

if (env.nodeEnv !== "development" && !productionApproved) {
  throw new Error(
    "This migration is restricted to development unless ALLOW_PRODUCTION_MIGRATION=true and MIGRATION_DATABASE exactly matches MONGODB_DB.",
  );
}

const { connectDatabase, databaseOptionsFromEnv, disconnectDatabase } = await import("../src/config/database");
const { UserModel } = await import("../src/models/User");
const { SessionModel } = await import("../src/models/Session");

const USER_FIELDS = [
  "pendingMfaTotpSecretEncrypted",
  "pendingMfaTotpSecretIv",
  "pendingMfaTotpSecretAuthTag",
  "pendingMfaEnrollmentExpiresAt",
  "mfaTotpSecretEncrypted",
  "mfaTotpSecretIv",
  "mfaTotpSecretAuthTag",
  "mfaRecoveryCodeHashes",
  "mfaEnabledAt",
] as const;
const INDEX_NAME = "idx_users_mfa_enrollment_expiry";

try {
  await connectDatabase({ ...databaseOptionsFromEnv(), autoIndex: false });
  console.log(apply ? "APPLYING migration" : "DRY RUN (no changes will be written; pass --apply to migrate)");

  const usersFilter = { $or: USER_FIELDS.map((field) => ({ [field]: { $exists: true } })) };
  const users = await UserModel.collection.countDocuments(usersFilter);
  console.log(`Users carrying MFA fields: ${users}`);
  if (apply && users > 0) {
    await UserModel.collection.updateMany(usersFilter, {
      $unset: Object.fromEntries(USER_FIELDS.map((field) => [field, ""])),
    });
  }

  const sessions = await SessionModel.collection.countDocuments({ mfaStepUpUntil: { $exists: true } });
  console.log(`Sessions carrying a step-up window: ${sessions}`);
  if (apply && sessions > 0) {
    await SessionModel.collection.updateMany({ mfaStepUpUntil: { $exists: true } }, { $unset: { mfaStepUpUntil: "" } });
  }

  const indexes = await UserModel.collection.indexes();
  const hasIndex = indexes.some((index) => index.name === INDEX_NAME);
  console.log(`Obsolete ${INDEX_NAME} index present: ${hasIndex}`);
  if (apply && hasIndex) {
    await UserModel.collection.dropIndex(INDEX_NAME);
  }

  console.log(apply ? "Migration applied." : "Dry run complete — nothing was changed.");
} finally {
  await disconnectDatabase();
}
