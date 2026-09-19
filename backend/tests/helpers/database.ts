import { randomUUID } from "node:crypto";

import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import { connectDatabase, disconnectDatabase } from "../../src/config/database";

export const TEST_DATABASE_PREFIX = "property_rental_test_";

let replicaSet: MongoMemoryReplSet | undefined;
let activeDatabaseName: string | undefined;

export async function startTestDatabase() {
  replicaSet ??= await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: "wiredTiger",
    },
  });

  activeDatabaseName = `${TEST_DATABASE_PREFIX}${randomUUID().replaceAll("-", "")}`;
  await connectDatabase({
    uri: replicaSet.getUri(),
    dbName: activeDatabaseName,
    maxPoolSize: 5,
  });

  return { dbName: activeDatabaseName, uri: replicaSet.getUri() };
}

export async function resetTestDatabase() {
  const databaseName = mongoose.connection.name;
  assertSafeTestDatabaseName(databaseName);
  await mongoose.connection.dropDatabase();
}

export async function clearTestCollections() {
  const databaseName = mongoose.connection.name;
  assertSafeTestDatabaseName(databaseName);
  const collections = await mongoose.connection.db?.collections();
  await Promise.all((collections ?? []).map((collection) => collection.deleteMany({})));
}

export async function stopTestDatabase() {
  await disconnectDatabase();
  await replicaSet?.stop();
  replicaSet = undefined;
  activeDatabaseName = undefined;
}

export function assertSafeTestDatabaseName(databaseName: string) {
  if (!databaseName.startsWith(TEST_DATABASE_PREFIX)) {
    throw new Error(`Refusing to drop non-test database: ${databaseName}`);
  }
}

export function getActiveTestDatabaseName() {
  if (!activeDatabaseName) {
    throw new Error("The test database has not been started.");
  }

  return activeDatabaseName;
}
