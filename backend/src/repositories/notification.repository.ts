import type { NotificationType } from "@rental/contracts";
import type { Types } from "mongoose";

import { NotificationModel } from "../models/Notification.js";
import { sessionOption, type RepositoryWriteOptions } from "./repository.types.js";

export interface CreateNotificationInput {
  recipientUserId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  route?: string | null;
}

export async function createNotification(input: CreateNotificationInput, options: RepositoryWriteOptions = {}) {
  const notification = new NotificationModel(input);
  await notification.save(sessionOption(options));
  return notification;
}

export function listNotificationsForRecipient(recipientUserId: Types.ObjectId, limit = 50) {
  return NotificationModel.find({ recipientUserId }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean().exec();
}

export function findNotificationForRecipient(notificationId: Types.ObjectId, recipientUserId: Types.ObjectId) {
  return NotificationModel.findOne({ _id: notificationId, recipientUserId }).lean().exec();
}

export function countUnreadNotificationsForRecipient(recipientUserId: Types.ObjectId) {
  return NotificationModel.countDocuments({ recipientUserId, readAt: null }).exec();
}

export function markNotificationRead(
  notificationId: Types.ObjectId,
  recipientUserId: Types.ObjectId,
  readAt: Date,
  options: RepositoryWriteOptions = {},
) {
  return NotificationModel.findOneAndUpdate(
    { _id: notificationId, recipientUserId, readAt: null },
    { $set: { readAt } },
    { ...sessionOption(options), returnDocument: "after" },
  )
    .lean()
    .exec();
}
