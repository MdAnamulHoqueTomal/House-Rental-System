import { spawn } from "node:child_process";

import { MongoMemoryReplSet } from "mongodb-memory-server";

const replicaSet = await MongoMemoryReplSet.create({
  replSet: {
    count: 1,
    storageEngine: "wiredTiger",
  },
});

const playwright = spawn(process.execPath, ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_ENV: "test",
    MONGODB_URI: replicaSet.getUri(),
    MONGODB_DB: "property_rental_test_e2e",
  },
  stdio: "inherit",
});

const forwardSignal = (signal) => {
  if (!playwright.killed) playwright.kill(signal);
};

process.once("SIGINT", () => forwardSignal("SIGINT"));
process.once("SIGTERM", () => forwardSignal("SIGTERM"));

const exitCode = await new Promise((resolve, reject) => {
  playwright.once("error", reject);
  playwright.once("exit", (code, signal) => resolve(signal ? 1 : (code ?? 1)));
});

await replicaSet.stop();
process.exitCode = exitCode;
