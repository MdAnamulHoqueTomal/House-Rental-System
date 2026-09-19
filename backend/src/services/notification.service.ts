import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";

import {
  countUnreadNotificationsForRecipient,
  findNotificationForRecipient,
  listNotificationsForRecipient,
  markNotificationRead,
} from "../repositories/notification.repository.js";
import { HttpError } from "../utils/http-error.js";

interface NotificationActor {
  id: string;
  role: UserRole;
}

/** Returns only notifications owned by the authenticated recipient. */
export async function listMyNotifications(actor: NotificationActor) {
  const recipientUserId = objectId(actor.id);
  const [notifications, unreadCount] = await Promise.all([
    listNotificationsForRecipient(recipientUserId),
    countUnreadNotificationsForRecipient(recipientUserId),
  ]);
  return { notifications, unreadCount };
}

/** Idempotently marks one recipient-owned notification as read. */
export async function readMyNotification(actor: NotificationActor, notificationId: string) {
  const recipientUserId = objectId(actor.id);
  const id = objectId(notificationId);
  const current = await findNotificationForRecipient(id, recipientUserId);
  if (!current) throw new HttpError(404, "NOT_FOUND", "Notification not found.");
  if (current.readAt) return current;

  const updated = await markNotificationRead(id, recipientUserId, new Date());
  if (updated) return updated;
  const concurrent = await findNotificationForRecipient(id, recipientUserId);
  if (!concurrent) throw new HttpError(404, "NOT_FOUND", "Notification not found.");
  return concurrent;
}

function objectId(value: string) {
  if (!Types.ObjectId.isValid(value)) throw new HttpError(400, "VALIDATION_FAILED", "Identifier is invalid.");
  return new Types.ObjectId(value);
}
