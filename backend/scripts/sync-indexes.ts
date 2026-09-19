try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    throw error;
  }
}

const { env } = await import("../src/config/env");

const productionSyncApproved =
  env.nodeEnv === "production" &&
  process.env.ALLOW_PRODUCTION_INDEX_SYNC === "true" &&
  process.env.INDEX_SYNC_DATABASE === env.mongodbDb;

if (env.nodeEnv !== "development" && !productionSyncApproved) {
  throw new Error(
    "Index synchronization is restricted to development unless ALLOW_PRODUCTION_INDEX_SYNC=true and INDEX_SYNC_DATABASE exactly matches MONGODB_DB.",
  );
}

if (env.nodeEnv === "development" && !env.mongodbDb.endsWith("_development")) {
  throw new Error("Development index synchronization requires a database name ending in _development.");
}

const { connectDatabase, databaseOptionsFromEnv, disconnectDatabase } = await import("../src/config/database");
const { createOperationalIndexes, verifyOperationalIndexes } = await import("../src/persistence/index-verifier");

try {
  await connectDatabase({ ...databaseOptionsFromEnv(), autoIndex: false });
  await createOperationalIndexes();

  const issues = await verifyOperationalIndexes();
  if (issues.length > 0) {
    throw new Error(`Index synchronization completed with ${issues.length} verification issue(s).`);
  }

  console.log("Operational MongoDB indexes synchronized and verified.");
} finally {
  await disconnectDatabase();
}
