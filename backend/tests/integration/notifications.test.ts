import { randomUUID } from "node:crypto";

import request from "supertest";
import { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { NotificationModel } from "../../src/models/Notification";
import { UserModel } from "../../src/models/User";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string) => signAccessToken({ sub: id, role: "CLIENT", jti: randomUUID() }, secret, 15);

describe.sequential("recipient notifications", () => {
  beforeAll(startTestDatabase);
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("lists only recipient-owned notifications and an exact unread count", async () => {
    const recipient = await createClient("notification-recipient@example.com");
    const other = await createClient("notification-other@example.com");
    await NotificationModel.create([
      notification(recipient._id, "First recipient event"),
      notification(recipient._id, "Second recipient event"),
      notification(other._id, "Private event for another user"),
    ]);

    await request(app).get("/api/v1/notifications/mine").expect(401);
    const response = await request(app)
      .get("/api/v1/notifications/mine")
      .set("Authorization", `Bearer ${token(recipient.id)}`)
      .expect(200);

    expect(response.body.data.unreadCount).toBe(2);
    expect(response.body.data.notifications).toHaveLength(2);
    expect(response.body.data.notifications.map((item: { title: string }) => item.title)).not.toContain(
      "Private event for another user",
    );
    expect(response.body.data.notifications[0]).not.toHaveProperty("__v");
  });

  it("prevents cross-recipient reads and makes concurrent read requests idempotent", async () => {
    const recipient = await createClient("read-recipient@example.com");
    const other = await createClient("read-other@example.com");
    const created = await NotificationModel.create(notification(recipient._id, "Read this event"));

    await request(app)
      .post(`/api/v1/notifications/${created.id}/read`)
      .set("Authorization", `Bearer ${token(other.id)}`)
      .expect(404);
    await request(app)
      .post("/api/v1/notifications/not-an-object-id/read")
      .set("Authorization", `Bearer ${token(recipient.id)}`)
      .expect(400);

    const [first, concurrent] = await Promise.all([
      request(app)
        .post(`/api/v1/notifications/${created.id}/read`)
        .set("Authorization", `Bearer ${token(recipient.id)}`),
      request(app)
        .post(`/api/v1/notifications/${created.id}/read`)
        .set("Authorization", `Bearer ${token(recipient.id)}`),
    ]);

    expect(first.status).toBe(200);
    expect(concurrent.status).toBe(200);
    expect(first.body.data.notification.readAt).toEqual(expect.any(String));
    expect(concurrent.body.data.notification.readAt).toEqual(expect.any(String));
    expect(await NotificationModel.countDocuments({ _id: created._id, readAt: { $ne: null } })).toBe(1);

    const idempotent = await request(app)
      .post(`/api/v1/notifications/${created.id}/read`)
      .set("Authorization", `Bearer ${token(recipient.id)}`)
      .expect(200);
    expect(idempotent.body.data.notification.readAt).toBe(first.body.data.notification.readAt);
  });
});

function createClient(email: string) {
  return UserModel.create({
    email,
    displayName: "Notification Client",
    passwordHash: "hash",
    role: "CLIENT",
    emailVerifiedAt: new Date(),
    verificationStatus: "APPROVED",
  });
}

function notification(recipientUserId: Types.ObjectId, title: string) {
  return {
    recipientUserId,
    type: "VISIT" as const,
    title,
    body: "A safe recipient-scoped notification body.",
    route: "/my-visits",
  };
}
