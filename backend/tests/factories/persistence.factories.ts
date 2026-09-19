import { createHash, randomUUID } from "node:crypto";

import type { AdminPermission } from "@rental/contracts";
import { Types } from "mongoose";

import type { GrantAdminPermissionInput } from "../../src/repositories/admin-permission.repository";
import type { CreateAgentInput } from "../../src/repositories/agent.repository";
import type { CreateDealInput } from "../../src/repositories/deal.repository";
import type { CreateNotificationInput } from "../../src/repositories/notification.repository";
import type {
  AppendCommissionLedgerInput,
  CreatePaymentInput,
  CreateWebhookEventInput,
} from "../../src/repositories/payment.repository";
import type { CreatePropertyInput } from "../../src/repositories/property.repository";
import type { CreateSessionInput } from "../../src/repositories/session.repository";
import type { CreateSystemSettingInput } from "../../src/repositories/setting.repository";
import type { CreateSupportCaseInput } from "../../src/repositories/support-case.repository";
import type { CreateUserInput } from "../../src/repositories/user.repository";
import type { CreateVerificationCaseInput } from "../../src/repositories/verification.repository";
import type { CreateVisitRequestInput } from "../../src/repositories/visit.repository";
import { encryptPrivateField } from "../../src/utils/field-encryption";

const TEST_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

export const factoryId = () => new Types.ObjectId();

export function userInput(overrides: Partial<CreateUserInput> = {}): CreateUserInput {
  const suffix = randomUUID();
  return {
    email: `user-${suffix}@example.com`,
    displayName: "Test User",
    passwordHash: `hashed-password-${suffix}`,
    role: "CLIENT",
    ...overrides,
  };
}

export function sessionInput(userId: Types.ObjectId, overrides: Partial<CreateSessionInput> = {}): CreateSessionInput {
  const suffix = randomUUID();
  return {
    userId,
    tokenHash: createHash("sha256").update(`token-${suffix}`).digest("hex"),
    familyId: `family-${suffix}`,
    expiresAt: new Date(Date.now() + 86_400_000),
    ipHash: createHash("sha256").update("127.0.0.1").digest("hex"),
    userAgentSummary: "Vitest",
    ...overrides,
  };
}

export function verificationCaseInput(
  applicantUserId: Types.ObjectId,
  overrides: Partial<CreateVerificationCaseInput> = {},
): CreateVerificationCaseInput {
  return {
    applicantUserId,
    documentUploadIds: [factoryId()],
    submittedAt: new Date(),
    phoneNumber: "+8801712345678",
    ...overrides,
  };
}

export function agentInput(overrides: Partial<CreateAgentInput> = {}): CreateAgentInput {
  const suffix = randomUUID();
  return {
    employeeCode: `AGENT-${suffix.replaceAll("-", "").slice(0, 20)}`,
    displayName: "Field Agent",
    email: `agent-${suffix}@example.com`,
    phoneEncrypted: encryptPrivateField("+8801712345678", TEST_ENCRYPTION_KEY),
    whatsappPhoneEncrypted: encryptPrivateField("+8801812345678", TEST_ENCRYPTION_KEY),
    ...overrides,
  };
}

export function propertyInput(
  ownerUserId: Types.ObjectId,
  overrides: Partial<CreatePropertyInput> = {},
): CreatePropertyInput {
  return {
    ownerUserId,
    title: "Test rental property",
    description: "A complete and valid test rental property description.",
    rentAmountMinor: 100_000,
    address: "Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.4125, 23.8103] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    ...overrides,
  };
}

export function visitInput(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  overrides: Partial<CreateVisitRequestInput> = {},
): CreateVisitRequestInput {
  return {
    propertyId,
    ownerUserId,
    clientUserId,
    requestedAt: new Date(),
    ...overrides,
  };
}

export function dealInput(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  successfulVisitId: Types.ObjectId,
  overrides: Partial<CreateDealInput> = {},
): CreateDealInput {
  return {
    propertyId,
    ownerUserId,
    clientUserId,
    successfulVisitId,
    agreedRentAmountMinor: 100_000,
    commissionRuleVersion: 1,
    commissionRateBps: 1000,
    commissionAmountMinor: 10_000,
    ownerPayoutAmountMinor: 90_000,
    ...overrides,
  };
}

export function paymentInput(
  dealId: Types.ObjectId,
  payerUserId: Types.ObjectId,
  overrides: Partial<CreatePaymentInput> = {},
): CreatePaymentInput {
  return {
    dealId,
    payerUserId,
    idempotencyKey: `payment-${randomUUID()}`,
    amountMinor: 100_000,
    ...overrides,
  };
}

export function webhookEventInput(overrides: Partial<CreateWebhookEventInput> = {}): CreateWebhookEventInput {
  const suffix = randomUUID();
  return {
    providerEventId: `event-${suffix}`,
    providerTransactionId: `transaction-${suffix}`,
    eventType: "VALIDATED_IPN",
    payloadHash: createHash("sha256").update(suffix).digest("hex"),
    ...overrides,
  };
}

export function commissionLedgerInput(
  dealId: Types.ObjectId,
  paymentId: Types.ObjectId,
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  overrides: Partial<AppendCommissionLedgerInput> = {},
): AppendCommissionLedgerInput {
  return {
    dealId,
    paymentId,
    propertyId,
    ownerUserId,
    clientUserId,
    currency: "BDT",
    rentCollectedAmountMinor: 100_000,
    commissionRuleVersion: 1,
    commissionRateBps: 1000,
    commissionAmountMinor: 10_000,
    ownerPayoutAmountMinor: 90_000,
    confirmedAt: new Date(),
    ...overrides,
  };
}

export function supportCaseInput(
  requesterUserId: Types.ObjectId,
  overrides: Partial<CreateSupportCaseInput> = {},
): CreateSupportCaseInput {
  return {
    requesterUserId,
    category: "GENERAL",
    subject: "Test support request",
    description: "A safe test support request description.",
    ...overrides,
  };
}

export function permissionGrantInput(
  adminUserId: Types.ObjectId,
  grantedByUserId: Types.ObjectId,
  permission: AdminPermission = "LISTING_MANAGEMENT",
  overrides: Partial<GrantAdminPermissionInput> = {},
): GrantAdminPermissionInput {
  return {
    adminUserId,
    grantedByUserId,
    permission,
    grantReason: "Required for test operations",
    ...overrides,
  };
}

export function settingInput(
  createdByUserId: Types.ObjectId,
  overrides: Partial<CreateSystemSettingInput> = {},
): CreateSystemSettingInput {
  return {
    key: "COMMISSION_RATE_BPS",
    version: 1,
    value: 1000,
    effectiveFrom: new Date(),
    createdByUserId,
    reason: "Initial test policy",
    ...overrides,
  };
}

export function notificationInput(
  recipientUserId: Types.ObjectId,
  overrides: Partial<CreateNotificationInput> = {},
): CreateNotificationInput {
  return {
    recipientUserId,
    type: "SYSTEM",
    title: "Test notification",
    body: "A safe test notification body.",
    ...overrides,
  };
}
