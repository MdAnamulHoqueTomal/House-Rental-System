import type { Types } from "mongoose";

import { ClientVisitQuotaModel } from "../models/ClientVisitQuota.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

/** Creates a monthly counter before concurrent transactions reserve request slots. */
export async function ensureClientVisitQuota(clientUserId: Types.ObjectId, monthKey: string, initialCount: number) {
  try {
    await ClientVisitQuotaModel.updateOne(
      { clientUserId, monthKey },
      { $setOnInsert: { clientUserId, monthKey, requestCount: initialCount } },
      { upsert: true },
    ).exec();
  } catch (error) {
    // A concurrent first request may win the unique monthly-key upsert. The existing counter is then authoritative.
    if (!isDuplicateKeyError(error)) throw error;
  }
}

function isDuplicateKeyError(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11_000;
}

/** Reserves one request slot without ever exceeding the configured monthly limit. */
export async function reserveClientVisitSlot(
  clientUserId: Types.ObjectId,
  monthKey: string,
  limit: number,
  options: RepositoryWriteOptions = {},
): Promise<boolean> {
  const reserved = await ClientVisitQuotaModel.findOneAndUpdate(
    { clientUserId, monthKey, requestCount: { $lt: limit } },
    { $inc: { requestCount: 1 } },
    { ...sessionOption(options), returnDocument: "after" },
  ).exec();
  return reserved !== null;
}
