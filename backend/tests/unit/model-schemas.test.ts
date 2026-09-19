import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { AuditLogModel } from "../../src/models/AuditLog";
import { CommissionLedgerModel } from "../../src/models/CommissionLedger";
import { ClientVisitQuotaModel } from "../../src/models/ClientVisitQuota";
import { DealModel } from "../../src/models/Deal";
import { operationalModels } from "../../src/models/index";
import { PaymentModel } from "../../src/models/Payment";
import { PaymentWebhookEventModel } from "../../src/models/PaymentWebhookEvent";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { PropertyModel } from "../../src/models/Property";
import { PropertyViewingSlotModel } from "../../src/models/PropertyViewingSlot";
import { RateLimitBucketModel } from "../../src/models/RateLimitBucket";
import { SessionModel } from "../../src/models/Session";
import { SystemSettingModel } from "../../src/models/SystemSetting";
import { UserModel } from "../../src/models/User";
import { VerificationCaseModel } from "../../src/models/VerificationCase";
import { VerificationUploadModel } from "../../src/models/VerificationUpload";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { VisitTimeProposalModel } from "../../src/models/VisitTimeProposal";

const objectId = () => new Types.ObjectId();

describe("operational model schemas", () => {
  it("registers the complete approved model catalog", () => {
    expect(operationalModels.map((model) => model.modelName)).toEqual([
      "User",
      "Session",
      "PlatformControl",
      "AdminPermissionGrant",
      "AuditLog",
      "VerificationCase",
      "VerificationUpload",
      "AgentProfile",
      "Property",
      "PropertyViewingSlot",
      "VisitRequest",
      "VisitTimeProposal",
      "Deal",
      "Payment",
      "PaymentWebhookEvent",
      "OwnerPropertyQuota",
      "ClientVisitQuota",
      "CommissionLedger",
      "SupportCase",
      "Notification",
      "SystemSetting",
      "RateLimitBucket",
    ]);
  });

  it("hides authentication, identity-document, Agent-contact, audit, and webhook secrets by default", () => {
    expect(UserModel.schema.path("passwordHash").options.select).toBe(false);
    expect(SessionModel.schema.path("tokenHash").options.select).toBe(false);
    expect(SessionModel.schema.path("tokenNonce").options.select).toBe(false);
    expect(VerificationCaseModel.schema.path("documentUploadIds").options.select).toBe(false);
    expect(VerificationUploadModel.schema.path("publicId").options.select).toBe(false);
    expect(VerificationUploadModel.schema.path("checksumSha256").options.select).toBe(false);
    expect(AgentProfileModel.schema.path("phoneEncrypted").options.select).toBe(false);
    expect(AuditLogModel.schema.path("ipHash").options.select).toBe(false);
    expect(PaymentWebhookEventModel.schema.path("payloadHash").options.select).toBe(false);
    expect(RateLimitBucketModel.schema.path("hashedKey").options.select).toBe(false);
    expect(PropertyModel.schema.path("bookingRevision").options.select).toBe(false);
  });

  it("defines every required unique, TTL, geospatial, participant, and reporting index by name", () => {
    const indexNames = operationalModels.flatMap((model) => model.schema.indexes().map(([, options]) => options.name));

    expect(indexNames).toEqual(
      expect.arrayContaining([
        "uq_users_email",
        "ttl_sessions_expires_at",
        "uq_platform_control_super_admin",
        "uq_admin_permissions_active",
        "idx_audit_target_created",
        "uq_verification_pending_applicant",
        "uq_verification_upload_applicant_asset",
        "ttl_verification_uploads_expiry",
        "idx_agents_assignment_availability",
        "geo_properties_location",
        "idx_properties_moderation_queue",
        "idx_properties_public_search",
        "uq_property_viewing_slots_window",
        "idx_property_viewing_slots_public",
        "idx_property_viewing_slots_owner",
        "uq_owner_property_quota_owner",
        "uq_client_visit_quota_month",
        "idx_visits_agent_status_scheduled",
        "uq_visits_active_property_client",
        "uq_visit_time_proposals_pending_per_visit",
        "uq_deals_successful_visit",
        "uq_deals_active_property_reservation",
        "uq_payments_idempotency",
        "uq_payment_webhook_provider_event",
        "idx_commission_reports_currency_confirmed",
        "idx_support_admin_status_updated",
        "idx_notifications_recipient_read_created",
        "uq_system_settings_current_key",
        "ttl_rate_limits_expires_at",
      ]),
    );
  });

  it("rejects obsolete roles and incomplete singleton control records", async () => {
    const user = new UserModel({
      displayName: "Invalid Role",
      email: "role@example.com",
      passwordHash: "hashed-password",
      role: "RENTER",
    });
    const control = new PlatformControlModel({ bootstrapCompletedAt: new Date() });

    await expect(user.validate()).rejects.toThrow("role");
    await expect(control.validate()).rejects.toThrow("superAdminUserId");
  });

  it("enforces permission, property, visit, Deal, payment, ledger, and setting invariants", async () => {
    const incompleteRevocation = new AdminPermissionGrantModel({
      active: false,
      adminUserId: objectId(),
      grantedByUserId: objectId(),
      grantReason: "Operational access",
      permission: "LISTING_MANAGEMENT",
    });
    const activeProperty = new PropertyModel({
      ownerUserId: objectId(),
      title: "Valid property title",
      description: "A sufficiently detailed property description.",
      rentAmountMinor: 100_000,
      address: "Dhaka",
      location: { type: "Point", coordinates: [90.4125, 23.8103] },
      type: "APARTMENT",
      bedrooms: 2,
      bathrooms: 1,
      status: "ACTIVE",
    });
    const assignedVisit = new VisitRequestModel({
      propertyId: objectId(),
      ownerUserId: objectId(),
      clientUserId: objectId(),
      requestedAt: new Date(),
      scheduledFor: new Date(),
      dateConfirmedAt: new Date(),
      status: "AGENT_ASSIGNED",
    });
    const invalidDeal = new DealModel({
      propertyId: objectId(),
      ownerUserId: objectId(),
      clientUserId: objectId(),
      successfulVisitId: objectId(),
      agreedRentAmountMinor: 100_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1000,
      commissionAmountMinor: 10_000,
      ownerPayoutAmountMinor: 80_000,
    });
    const invalidPayment = new PaymentModel({
      dealId: objectId(),
      payerUserId: objectId(),
      idempotencyKey: "payment-1",
      providerTransactionId: "transaction-1",
      status: "CONFIRMED",
      amountMinor: 100_000,
    });
    const invalidLedger = new CommissionLedgerModel({
      dealId: objectId(),
      paymentId: objectId(),
      propertyId: objectId(),
      ownerUserId: objectId(),
      clientUserId: objectId(),
      currency: "BDT",
      rentCollectedAmountMinor: 100_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1000,
      commissionAmountMinor: 10_000,
      ownerPayoutAmountMinor: 80_000,
      confirmedAt: new Date(),
    });
    const invalidSetting = new SystemSettingModel({
      key: "COMMISSION_RATE_BPS",
      version: 1,
      value: 10_001,
      effectiveFrom: new Date(),
      createdByUserId: objectId(),
      reason: "Initial policy",
    });
    const invalidClientVisitQuota = new ClientVisitQuotaModel({
      clientUserId: objectId(),
      monthKey: "2026-13",
      requestCount: 0,
    });
    const overbookedViewingSlot = new PropertyViewingSlotModel({
      propertyId: objectId(),
      ownerUserId: objectId(),
      startAt: new Date("2030-09-05T04:00:00.000Z"),
      endAt: new Date("2030-09-05T05:00:00.000Z"),
      timezone: "Asia/Dhaka",
      capacity: 3,
      reservedCount: 4,
    });
    const proposerUserId = objectId();
    const selfRespondedProposal = new VisitTimeProposalModel({
      visitRequestId: objectId(),
      proposedByUserId: proposerUserId,
      proposedByRole: "CLIENT",
      startAt: new Date("2030-09-05T04:00:00.000Z"),
      endAt: new Date("2030-09-05T04:30:00.000Z"),
      timezone: "Asia/Dhaka",
      status: "ACCEPTED",
      expiresAt: new Date("2030-09-05T03:00:00.000Z"),
      respondingUserId: proposerUserId,
      respondingRole: "CLIENT",
      respondedAt: new Date(),
    });

    await expect(incompleteRevocation.validate()).rejects.toThrow("revocation metadata");
    await expect(activeProperty.validate()).rejects.toThrow("accepted commission and contact terms");
    await expect(assignedVisit.validate()).rejects.toThrow("requires an assigned Agent");
    await expect(invalidDeal.validate()).rejects.toThrow("must equal the agreed rent");
    await expect(invalidPayment.validate()).rejects.toThrow("verified webhook metadata");
    await expect(invalidLedger.validate()).rejects.toThrow("must equal the rent collected");
    await expect(invalidSetting.validate()).rejects.toThrow("requires an integer value");
    await expect(invalidClientVisitQuota.validate()).rejects.toThrow("monthKey");
    await expect(overbookedViewingSlot.validate()).rejects.toThrow("cannot exceed capacity");
    await expect(selfRespondedProposal.validate()).rejects.toThrow("cannot respond to their own proposal");
  });
});
