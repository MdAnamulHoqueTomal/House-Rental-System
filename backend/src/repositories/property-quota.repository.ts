import type { Types } from "mongoose";

import { OwnerPropertyQuotaModel } from "../models/OwnerPropertyQuota.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

/** Reserves one owner listing slot without ever exceeding the configured limit. */
export async function reserveOwnerPropertySlot(
  ownerUserId: Types.ObjectId,
  limit: number,
  options: RepositoryWriteOptions = {},
): Promise<boolean> {
  const reserved = await OwnerPropertyQuotaModel.findOneAndUpdate(
    { ownerUserId, activePropertyCount: { $lt: limit } },
    { $inc: { activePropertyCount: 1 } },
    { ...sessionOption(options), returnDocument: "after" },
  ).exec();
  return reserved !== null;
}

/** Creates the durable quota counter before concurrent transactions reserve listing slots. */
export async function ensureOwnerPropertyQuota(ownerUserId: Types.ObjectId, initialCount: number) {
  await OwnerPropertyQuotaModel.updateOne(
    { ownerUserId },
    { $setOnInsert: { ownerUserId, activePropertyCount: initialCount } },
    { upsert: true },
  ).exec();
}

export function releaseOwnerPropertySlot(ownerUserId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return OwnerPropertyQuotaModel.updateOne(
    { ownerUserId, activePropertyCount: { $gt: 0 } },
    { $inc: { activePropertyCount: -1 } },
    sessionOption(options),
  ).exec();
}
