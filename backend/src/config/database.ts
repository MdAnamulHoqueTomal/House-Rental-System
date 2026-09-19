import mongoose from "mongoose";

import { env } from "./env.js";

export interface DatabaseConnectionOptions {
  uri: string;
  dbName: string;
  maxPoolSize?: number;
  autoIndex?: boolean;
  maxIdleTimeMS?: number;
  waitQueueTimeoutMS?: number;
  socketTimeoutMS?: number;
}

let connectionPromise: Promise<typeof mongoose> | undefined;

export function connectDatabase(options: DatabaseConnectionOptions = databaseOptionsFromEnv()) {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }

  connectionPromise ??= mongoose
    .connect(options.uri, {
      dbName: options.dbName,
      autoIndex: options.autoIndex ?? false,
      maxPoolSize: options.maxPoolSize ?? 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 10_000,
      maxIdleTimeMS: options.maxIdleTimeMS ?? 60_000,
      waitQueueTimeoutMS: options.waitQueueTimeoutMS ?? 5_000,
      socketTimeoutMS: options.socketTimeoutMS ?? 20_000,
    })
    .catch((error: unknown) => {
      connectionPromise = undefined;
      throw error;
    });

  return connectionPromise;
}

export async function disconnectDatabase() {
  connectionPromise = undefined;

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function databaseOptionsFromEnv(): DatabaseConnectionOptions {
  if (!env.mongodbUri) {
    throw new Error("MONGODB_URI is required to connect to MongoDB.");
  }

  return {
    uri: env.mongodbUri,
    dbName: env.mongodbDb,
    maxPoolSize: env.mongodbMaxPoolSize,
    autoIndex: env.nodeEnv !== "production",
  };
}
