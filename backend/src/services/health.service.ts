import { API_VERSION, APP_NAME, type HealthStatus } from "@rental/contracts";
import mongoose from "mongoose";

export interface HealthSnapshot {
  application: typeof APP_NAME;
  version: typeof API_VERSION;
  service: "api";
  status: HealthStatus;
  timestamp: Date;
}

export function getHealthSnapshot(now: Date = new Date()): HealthSnapshot {
  return {
    application: APP_NAME,
    version: API_VERSION,
    service: "api",
    status: "ok",
    timestamp: now,
  };
}

/** Confirms that this function instance can reach MongoDB before accepting dependent traffic. */
export async function getReadinessSnapshot(
  now: Date = new Date(),
  pingDatabase: () => Promise<unknown> = pingMongoDatabase,
): Promise<HealthSnapshot> {
  await pingDatabase();
  return getHealthSnapshot(now);
}

export function getVersionSnapshot() {
  return {
    application: APP_NAME,
    version: API_VERSION,
  };
}

async function pingMongoDatabase() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error("MongoDB connection is not ready.");
  }

  await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 1_000 });
}
