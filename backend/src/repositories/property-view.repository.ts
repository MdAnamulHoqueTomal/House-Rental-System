import type { Types } from "mongoose";

import { PropertyModel } from "../models/Property.js";
import { PropertyViewDailyBucketModel } from "../models/PropertyViewDailyBucket.js";

/** Atomically increments today's eligible-view counter for one Property. Never stores raw IP/fingerprint data. */
export async function recordEligiblePropertyView(propertyId: Types.ObjectId, dateKey: string) {
  await PropertyViewDailyBucketModel.updateOne(
    { propertyId, dateKey },
    { $inc: { viewCount: 1 } },
    { upsert: true },
  ).exec();
}

/** Sums recorded views across all Properties for the inclusive local-date range. */
export async function sumPropertyViewsInRange(startDateKey: string, endDateKey: string) {
  const [result] = await PropertyViewDailyBucketModel.aggregate<{ total: number }>(
    [
      { $match: { dateKey: { $gte: startDateKey, $lte: endDateKey } } },
      { $group: { _id: null, total: { $sum: "$viewCount" } } },
    ],
    { maxTimeMS: 5_000 },
  ).exec();
  return result?.total ?? 0;
}

export interface TopViewedProperty {
  propertyId: Types.ObjectId;
  title: string;
  ownerId: Types.ObjectId;
  count: number;
}

/** Returns the top-N viewed Properties for the inclusive local-date range, deterministically tie-broken by id. */
export async function topViewedProperties(
  startDateKey: string,
  endDateKey: string,
  limit: number,
): Promise<TopViewedProperty[]> {
  const rows = await PropertyViewDailyBucketModel.aggregate<{
    _id: Types.ObjectId;
    count: number;
    property: { title: string; ownerUserId: Types.ObjectId } | null;
  }>(
    [
      { $match: { dateKey: { $gte: startDateKey, $lte: endDateKey } } },
      { $group: { _id: "$propertyId", count: { $sum: "$viewCount" } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: limit },
      {
        $lookup: {
          from: PropertyModel.collection.name,
          localField: "_id",
          foreignField: "_id",
          pipeline: [{ $project: { title: 1, ownerUserId: 1 } }],
          as: "properties",
        },
      },
      { $set: { property: { $arrayElemAt: ["$properties", 0] } } },
      { $unset: "properties" },
    ],
    { maxTimeMS: 5_000 },
  ).exec();

  return rows
    .filter((row) => row.property !== null)
    .map((row) => ({
      propertyId: row._id,
      title: row.property!.title,
      ownerId: row.property!.ownerUserId,
      count: row.count,
    }));
}

/** Earliest local calendar day any view bucket exists for, or null when no view has ever been recorded. */
export async function earliestPropertyViewDateKey() {
  const doc = await PropertyViewDailyBucketModel.findOne({}, { dateKey: 1 })
    .sort({ dateKey: 1 })
    .maxTimeMS(3_000)
    .lean()
    .exec();
  return doc?.dateKey ?? null;
}

/** Deletes buckets older than the retention cutoff (25 months). Intended for a scheduled maintenance job. */
export async function pruneExpiredPropertyViewBuckets(cutoffDateKey: string) {
  const result = await PropertyViewDailyBucketModel.deleteMany({ dateKey: { $lt: cutoffDateKey } }).exec();
  return result.deletedCount ?? 0;
}
