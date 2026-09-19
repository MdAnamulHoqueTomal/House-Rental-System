try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    throw error;
  }
}

const { app } = await import("./app.js");
const { connectDatabase, disconnectDatabase } = await import("./config/database.js");
const { env } = await import("./config/env.js");

await connectDatabase();

const server = app.listen(env.port, "0.0.0.0", () => {
  console.log(`Rental API listening on http://localhost:${env.port}`);
});

function shutdown(signal: string) {
  console.log(`${signal} received; closing HTTP server.`);
  server.close((error) => {
    void finishShutdown(error);
  });
}

async function finishShutdown(error?: Error) {
  if (error) {
    console.error("HTTP server shutdown failed.", error);
    process.exitCode = 1;
  }

  try {
    await disconnectDatabase();
  } catch (databaseError) {
    console.error("MongoDB shutdown failed.", databaseError);
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
