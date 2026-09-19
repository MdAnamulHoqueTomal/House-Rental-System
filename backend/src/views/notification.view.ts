interface NotificationViewInput {
  _id: { toString(): string };
  recipientUserId: { toString(): string };
  type: string;
  title: string;
  body: string;
  route: string | null;
  readAt: Date | null;
  createdAt: Date;
}

/** Presents recipient-safe notification content without internal persistence fields. */
export function presentNotification(notification: NotificationViewInput) {
  return {
    id: String(notification._id),
    recipientId: String(notification.recipientUserId),
    type: notification.type,
    title: notification.title,
    body: notification.body,
    route: notification.route,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}
