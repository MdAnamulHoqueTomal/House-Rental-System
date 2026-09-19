import { NOTIFICATION_TYPES, type NotificationType } from "@rental/contracts";
import { Schema, Types } from "mongoose";

import { auditedSchemaOptions, getOrCreateModel, type AuditTimestamps } from "./model-helpers.js";

export interface Notification extends AuditTimestamps {
  recipientUserId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  route: string | null;
  readAt: Date | null;
}

const notificationSchema = new Schema<Notification>(
  {
    recipientUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    type: { type: String, required: true, enum: NOTIFICATION_TYPES },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
    route: { type: String, trim: true, maxlength: 500, default: null },
    readAt: { type: Date, default: null },
  },
  auditedSchemaOptions,
);

notificationSchema.index(
  { recipientUserId: 1, readAt: 1, createdAt: -1 },
  { name: "idx_notifications_recipient_read_created" },
);

export const NotificationModel = getOrCreateModel("Notification", notificationSchema);
