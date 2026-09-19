import type { ViewingSlotInputDto } from "@rental/contracts";
import type { Types } from "mongoose";

import { PropertyViewingSlotModel } from "../models/PropertyViewingSlot.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export function createPropertyViewingSlots(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  slots: ViewingSlotInputDto[],
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.insertMany(
    slots.map((slot) => ({
      propertyId,
      ownerUserId,
      startAt: new Date(slot.startAt),
      endAt: new Date(slot.endAt),
      timezone: slot.timezone,
      capacity: slot.capacity,
    })),
    sessionOption(options),
  );
}

export function createPropertyViewingSlot(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  slot: ViewingSlotInputDto,
  options: RepositoryWriteOptions = {},
) {
  const document = new PropertyViewingSlotModel({
    propertyId,
    ownerUserId,
    startAt: new Date(slot.startAt),
    endAt: new Date(slot.endAt),
    timezone: slot.timezone,
    capacity: slot.capacity,
  });
  return document.save(sessionOption(options));
}

export function listPropertyViewingSlots(propertyId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyViewingSlotModel.find({ propertyId }, null, sessionOption(options))
    .sort({ startAt: 1, _id: 1 })
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

export function listViewingSlotsForProperties(propertyIds: Types.ObjectId[]) {
  if (propertyIds.length === 0) return Promise.resolve([]);
  return PropertyViewingSlotModel.find({ propertyId: { $in: propertyIds } })
    .sort({ startAt: 1, _id: 1 })
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

export function listPublicPropertyViewingSlots(propertyId: Types.ObjectId, now: Date) {
  return PropertyViewingSlotModel.find({
    propertyId,
    status: "OPEN",
    startAt: { $gt: now },
  })
    .sort({ startAt: 1, _id: 1 })
    .limit(20)
    .maxTimeMS(5_000)
    .lean()
    .exec();
}

export function countFutureOpenPropertyViewingSlots(
  propertyId: Types.ObjectId,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.countDocuments(
    { propertyId, status: "OPEN", startAt: { $gt: now } },
    sessionOption(options),
  ).exec();
}

export function hasFutureOpenPropertyViewingSlot(
  propertyId: Types.ObjectId,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.findOne(
    { propertyId, status: "OPEN", startAt: { $gt: now } },
    { _id: 1 },
    sessionOption(options),
  )
    .lean()
    .exec();
}

export function findPropertyViewingSlotById(slotId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyViewingSlotModel.findById(slotId, null, sessionOption(options)).lean().exec();
}

export function reservePropertyViewingSlot(
  slotId: Types.ObjectId,
  propertyId: Types.ObjectId,
  expectedRevision: number,
  now: Date,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.findOneAndUpdate(
    {
      _id: slotId,
      propertyId,
      status: "OPEN",
      revision: expectedRevision,
      startAt: { $gt: now },
      $expr: { $lt: ["$reservedCount", "$capacity"] },
    },
    { $inc: { reservedCount: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function releasePropertyViewingSlotSeat(slotId: Types.ObjectId, options: RepositoryWriteOptions = {}) {
  return PropertyViewingSlotModel.findOneAndUpdate(
    { _id: slotId, reservedCount: { $gt: 0 } },
    { $inc: { reservedCount: -1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function findOverlappingPropertyViewingSlot(
  propertyId: Types.ObjectId,
  startAt: Date,
  endAt: Date,
  excludedSlotId?: Types.ObjectId,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.findOne(
    {
      propertyId,
      status: "OPEN",
      startAt: { $lt: endAt },
      endAt: { $gt: startAt },
      ...(excludedSlotId ? { _id: { $ne: excludedSlotId } } : {}),
    },
    null,
    sessionOption(options),
  )
    .lean()
    .exec();
}

export function updateOwnedPropertyViewingSlot(
  slotId: Types.ObjectId,
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  expectedRevision: number,
  slot: ViewingSlotInputDto,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.findOneAndUpdate(
    {
      _id: slotId,
      propertyId,
      ownerUserId,
      status: "OPEN",
      reservedCount: 0,
      revision: expectedRevision,
    },
    {
      $set: {
        startAt: new Date(slot.startAt),
        endAt: new Date(slot.endAt),
        timezone: slot.timezone,
        capacity: slot.capacity,
      },
      $inc: { revision: 1 },
    },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}

export function closeOwnedPropertyViewingSlot(
  slotId: Types.ObjectId,
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  expectedRevision: number,
  options: RepositoryWriteOptions = {},
) {
  return PropertyViewingSlotModel.findOneAndUpdate(
    { _id: slotId, propertyId, ownerUserId, status: "OPEN", revision: expectedRevision },
    { $set: { status: "CLOSED" }, $inc: { revision: 1 } },
    { ...sessionOption(options), returnDocument: "after", runValidators: true },
  ).exec();
}
