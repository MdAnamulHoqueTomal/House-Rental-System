import { randomUUID } from "node:crypto";

import { dashboardOverviewSchema, type DashboardMetricKey, type UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { DealModel } from "../../src/models/Deal";
import { NotificationModel } from "../../src/models/Notification";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VerificationCaseModel } from "../../src/models/VerificationCase";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const token = (id: string, role: UserRole) => signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15);

describe.sequential("role-scoped dashboard", () => {
  beforeAll(startTestDatabase);
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("returns only persisted participant metrics and recipient-owned recent activity", async () => {
    const owner = await createUser("HOUSE_OWNER", "dashboard-owner@example.com");
    const client = await createUser("CLIENT", "dashboard-client@example.com");
    const otherOwner = await createUser("HOUSE_OWNER", "dashboard-other-owner@example.com");
    const otherClient = await createUser("CLIENT", "dashboard-other-client@example.com");
    const reviewer = await createUser("ADMIN", "dashboard-reviewer@example.com");
    const property = await activeProperty(owner._id, reviewer._id, "Dashboard active home");
    await PropertyModel.create({
      ownerUserId: owner._id,
      title: "Dashboard private draft",
      description: "A valid private dashboard draft property description.",
      rentAmountMinor: 80_000,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4, 23.8] },
      type: "ROOM",
      bedrooms: 1,
      bathrooms: 1,
    });
    await activeProperty(otherOwner._id, reviewer._id, "Other owner's home");

    const future = new Date(Date.now() + 86_400_000);
    const visits = await VisitRequestModel.create([
      {
        propertyId: property._id,
        ownerUserId: owner._id,
        clientUserId: client._id,
        requestedAt: new Date(),
      },
      {
        propertyId: new Types.ObjectId(),
        ownerUserId: owner._id,
        clientUserId: client._id,
        status: "DATE_CONFIRMED",
        requestedAt: new Date(),
        scheduledFor: future,
        dateConfirmedAt: new Date(),
      },
      {
        propertyId: new Types.ObjectId(),
        ownerUserId: otherOwner._id,
        clientUserId: otherClient._id,
        requestedAt: new Date(),
      },
    ]);
    await DealModel.create({
      propertyId: property._id,
      ownerUserId: owner._id,
      clientUserId: client._id,
      successfulVisitId: visits[0]!._id,
      agreedRentAmountMinor: 100_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 10_000,
      ownerPayoutAmountMinor: 90_000,
    });
    await NotificationModel.create([
      notification(owner._id, "Unread owner activity"),
      { ...notification(owner._id, "Read owner activity"), readAt: new Date() },
      notification(otherOwner._id, "Private other-owner activity"),
    ]);

    await request(app).get("/api/v1/dashboard").expect(401);
    const ownerResponse = await dashboard(owner.id, "HOUSE_OWNER");
    const clientResponse = await dashboard(client.id, "CLIENT");

    expect(dashboardOverviewSchema.safeParse(ownerResponse.body.data).success).toBe(true);
    expect(metrics(ownerResponse.body.data.metrics)).toMatchObject({
      MY_TOTAL_PROPERTIES: 2,
      MY_ACTIVE_PROPERTIES: 1,
      MY_ACTIVE_VISITS: 2,
      MY_UPCOMING_VISITS: 1,
      MY_ACTIVE_DEALS: 1,
      UNREAD_NOTIFICATIONS: 1,
    });
    expect(ownerResponse.body.data.recentNotifications).toHaveLength(2);
    expect(ownerResponse.body.data.recentNotifications.map((item: { title: string }) => item.title)).not.toContain(
      "Private other-owner activity",
    );
    expect(metrics(clientResponse.body.data.metrics)).toEqual({
      MY_ACTIVE_VISITS: 2,
      MY_UPCOMING_VISITS: 1,
      MY_ACTIVE_DEALS: 1,
      UNREAD_NOTIFICATIONS: 0,
    });
  });

  it("projects staff metrics only for the Admin's live permission grants", async () => {
    const admin = await createUser("ADMIN", "dashboard-admin@example.com");
    const owner = await createUser("HOUSE_OWNER", "dashboard-pending-owner@example.com");
    await PropertyModel.create({
      ownerUserId: owner._id,
      title: "Pending dashboard property",
      description: "A valid pending dashboard property description.",
      rentAmountMinor: 90_000,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.41, 23.81] },
      type: "APARTMENT",
      bedrooms: 2,
      bathrooms: 1,
      status: "PENDING_REVIEW",
      termsAcceptedAt: new Date(),
    });
    await VerificationCaseModel.create({
      applicantUserId: owner._id,
      documentUploadIds: [new Types.ObjectId()],
      submittedAt: new Date(),
    });
    await VisitRequestModel.create({
      propertyId: new Types.ObjectId(),
      ownerUserId: owner._id,
      clientUserId: new Types.ObjectId(),
      requestedAt: new Date(),
    });
    await AdminPermissionGrantModel.create({
      adminUserId: admin._id,
      permission: "LISTING_MANAGEMENT",
      grantedByUserId: admin._id,
      grantReason: "Dashboard integration test",
    });

    const response = await dashboard(admin.id, "ADMIN");

    expect(metrics(response.body.data.metrics)).toEqual({
      UNREAD_NOTIFICATIONS: 0,
      PENDING_PROPERTIES: 1,
    });
    expect(response.body.data.metrics.map((item: { key: string }) => item.key)).not.toEqual(
      expect.arrayContaining(["PENDING_VERIFICATIONS", "ACTIVE_VISITS", "AWAITING_PAYMENT_DEALS"]),
    );
  });

  it("keeps the pending-verification dashboard metric equal to the actionable queue total", async () => {
    const admin = await createUser("ADMIN", "dashboard-verification-admin@example.com");
    const activeApplicant = await createUser("CLIENT", "dashboard-active-applicant@example.com");
    const inactiveApplicant = await createUser("HOUSE_OWNER", "dashboard-inactive-applicant@example.com");
    await UserModel.findByIdAndUpdate(inactiveApplicant._id, { $set: { status: "DEACTIVATED" } });
    await AdminPermissionGrantModel.create({
      adminUserId: admin._id,
      permission: "USER_VERIFICATION",
      grantedByUserId: admin._id,
      grantReason: "Dashboard verification parity test",
    });
    await VerificationCaseModel.create([
      {
        applicantUserId: activeApplicant._id,
        documentUploadIds: [new Types.ObjectId()],
        submittedAt: new Date(),
      },
      {
        applicantUserId: inactiveApplicant._id,
        documentUploadIds: [new Types.ObjectId()],
        submittedAt: new Date(),
      },
      {
        applicantUserId: new Types.ObjectId(),
        documentUploadIds: [new Types.ObjectId()],
        submittedAt: new Date(),
      },
    ]);

    const [dashboardResponse, queueResponse] = await Promise.all([
      dashboard(admin.id, "ADMIN"),
      request(app)
        .get("/api/v1/verification-cases/review-queue")
        .set("Authorization", `Bearer ${token(admin.id, "ADMIN")}`)
        .expect(200),
    ]);

    expect(metrics(dashboardResponse.body.data.metrics).PENDING_VERIFICATIONS).toBe(queueResponse.body.data.total);
    expect(queueResponse.body.data).toMatchObject({ total: 1, integrityExceptionCount: 2 });
  });
});

function dashboard(userId: string, role: UserRole) {
  return request(app)
    .get("/api/v1/dashboard")
    .set("Authorization", `Bearer ${token(userId, role)}`)
    .expect(200);
}

function metrics(rows: Array<{ key: DashboardMetricKey; value: number }>) {
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function createUser(role: UserRole, email: string) {
  return UserModel.create({
    email,
    displayName: `${role} dashboard user`,
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
    verificationStatus: role === "HOUSE_OWNER" || role === "CLIENT" ? "APPROVED" : null,
  });
}

function activeProperty(ownerUserId: Types.ObjectId, reviewerUserId: Types.ObjectId, title: string) {
  return PropertyModel.create({
    ownerUserId,
    title,
    description: "A valid active dashboard property description.",
    rentAmountMinor: 100_000,
    address: "Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    status: "ACTIVE",
    termsAcceptedAt: new Date(),
    reviewedAt: new Date(),
    reviewedByUserId: reviewerUserId,
  });
}

function notification(recipientUserId: Types.ObjectId, title: string) {
  return {
    recipientUserId,
    type: "SYSTEM" as const,
    title,
    body: "A safe role-scoped dashboard activity message.",
    route: "/notifications",
  };
}
