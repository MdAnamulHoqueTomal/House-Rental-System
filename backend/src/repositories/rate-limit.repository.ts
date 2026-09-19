import { RateLimitBucketModel } from "../models/RateLimitBucket.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface RateLimitWindowInput {
  hashedKey: string;
  action: string;
  windowStart: Date;
  expiresAt: Date;
}

export function incrementRateLimitBucket(input: RateLimitWindowInput, options: RepositoryWriteOptions = {}) {
  return RateLimitBucketModel.findOneAndUpdate(
    {
      hashedKey: input.hashedKey,
      action: input.action,
      windowStart: input.windowStart,
    },
    {
      $inc: { count: 1 },
      $setOnInsert: {
        hashedKey: input.hashedKey,
        action: input.action,
        windowStart: input.windowStart,
        expiresAt: input.expiresAt,
      },
    },
    {
      ...sessionOption(options),
      returnDocument: "after",
      setDefaultsOnInsert: true,
      upsert: true,
    },
  ).exec();
}
