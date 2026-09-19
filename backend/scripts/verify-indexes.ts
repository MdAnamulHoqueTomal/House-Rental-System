try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    throw error;
  }
}

const { connectDatabase, databaseOptionsFromEnv, disconnectDatabase } = await import("../src/config/database");
const { verifyOperationalIndexes } = await import("../src/persistence/index-verifier");

try {
  await connectDatabase({ ...databaseOptionsFromEnv(), autoIndex: false });
  const issues = await verifyOperationalIndexes();

  if (issues.length > 0) {
    for (const issue of issues) {
      console.error(`${issue.model}.${issue.index}: ${issue.reason}`);
    }
    process.exitCode = 1;
  } else {
    console.log("Operational MongoDB indexes verified.");
  }
} finally {
  await disconnectDatabase();
}
