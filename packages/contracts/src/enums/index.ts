export const USER_ROLES = ["SUPER_ADMIN", "ADMIN", "HOUSE_OWNER", "CLIENT"] as const;
export const USER_STATUSES = ["ACTIVE", "SUSPENDED", "BANNED", "DEACTIVATED"] as const;

export const ADMIN_PERMISSIONS = [
  "USER_VERIFICATION",
  "LISTING_MANAGEMENT",
  "VISIT_COORDINATION",
  "AGENT_MANAGEMENT",
  "AGENT_ASSIGNMENT",
  "DEAL_FINALIZATION",
  "FRAUD_MODERATION",
  "SUPPORT_DISPUTES",
  "REPORTS_READONLY",
] as const;

export const VERIFICATION_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export const PROPERTY_STATUSES = [
  "DRAFT",
  "PENDING_REVIEW",
  "ACTIVE",
  "DEAL_CONFIRMED",
  "FLAGGED",
  "ARCHIVED",
] as const;
export const VISIT_STATUSES = [
  "PENDING",
  "DATE_CONFIRMED",
  "AGENT_ASSIGNED",
  "VISITED",
  "DEAL_SUCCESSFUL",
  "DEAL_FAILED",
  "WITHDRAWN",
] as const;
export const DEAL_STATUSES = [
  "NOT_STARTED",
  "AWAITING_PAYMENT",
  "PAYMENT_CONFIRMED",
  "CONTACT_RELEASED",
  "COMPLETED",
  "CANCELLED",
] as const;
export const PAYMENT_ATTEMPT_STATUSES = ["PENDING", "CONFIRMED", "FAILED", "CANCELLED", "EXPIRED"] as const;
export const PAYMENT_PROVIDERS = ["SSLCOMMERZ"] as const;
export const AGENT_STATUSES = ["ACTIVE", "SUSPENDED", "INACTIVE"] as const;
export const SUPPORT_CASE_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
export const NOTIFICATION_TYPES = [
  "SYSTEM",
  "VERIFICATION",
  "PROPERTY",
  "VISIT",
  "DEAL",
  "PAYMENT",
  "SUPPORT",
] as const;
export const SYSTEM_SETTING_KEYS = [
  "COMMISSION_RATE_BPS",
  "OWNER_PROPERTY_LIMIT",
  "CLIENT_MONTHLY_VISIT_LIMIT",
  "VERIFICATION_RULES",
  "NOTIFICATION_SETTINGS",
] as const;
export const PROPERTY_TYPES = ["APARTMENT", "HOUSE", "CONDO", "TOWNHOUSE", "STUDIO", "ROOM"] as const;
export const CURRENCY_CODES = ["BDT"] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export type DealStatus = (typeof DEAL_STATUSES)[number];
export type PaymentAttemptStatus = (typeof PAYMENT_ATTEMPT_STATUSES)[number];
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export type SupportCaseStatus = (typeof SUPPORT_CASE_STATUSES)[number];
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export type SystemSettingKey = (typeof SYSTEM_SETTING_KEYS)[number];
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export type CurrencyCode = (typeof CURRENCY_CODES)[number];
