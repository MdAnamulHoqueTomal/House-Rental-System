import { z } from "zod";

import {
  ADMIN_PERMISSIONS,
  AGENT_STATUSES,
  CURRENCY_CODES,
  DEAL_STATUSES,
  NOTIFICATION_TYPES,
  PAYMENT_ATTEMPT_STATUSES,
  PAYMENT_PROVIDERS,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  SUPPORT_CASE_STATUSES,
  SYSTEM_SETTING_KEYS,
  USER_ROLES,
  USER_STATUSES,
  VERIFICATION_STATUSES,
  VISIT_STATUSES,
} from "./enums/index.js";
import { propertyViewingSlotsDraftSchema } from "./viewing.js";

export * from "./enums/index.js";
export * from "./booking.js";
export * from "./payments.js";
export * from "./platform-policy.js";
export * from "./reporting.js";
export * from "./viewing.js";

export const APP_NAME = "Rental Platform" as const;
export const API_VERSION = "v1" as const;
export const HEALTH_STATUSES = ["ok"] as const;

export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const idSchema = z.string().min(1);
export const isoDateTimeSchema = z.string().datetime({ offset: true });
export const healthStatusSchema = z.enum(HEALTH_STATUSES);
export const userRoleSchema = z.enum(USER_ROLES);
export const userStatusSchema = z.enum(USER_STATUSES);
export const adminPermissionSchema = z.enum(ADMIN_PERMISSIONS);
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export const propertyStatusSchema = z.enum(PROPERTY_STATUSES);
export const visitStatusSchema = z.enum(VISIT_STATUSES);
export const dealStatusSchema = z.enum(DEAL_STATUSES);
export const paymentAttemptStatusSchema = z.enum(PAYMENT_ATTEMPT_STATUSES);
export const paymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export const agentStatusSchema = z.enum(AGENT_STATUSES);
export const supportCaseStatusSchema = z.enum(SUPPORT_CASE_STATUSES);
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export const systemSettingKeySchema = z.enum(SYSTEM_SETTING_KEYS);
export const propertyTypeSchema = z.enum(PROPERTY_TYPES);
export const currencyCodeSchema = z.enum(CURRENCY_CODES);

/**
 * Shared owner-listing input contract. Both the browser and API use this schema
 * so preflight validation and authoritative request validation cannot drift.
 */
export const propertyDraftSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Property title must be at least 5 characters.")
    .max(160, "Property title must not exceed 160 characters."),
  description: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters.")
    .max(5000, "Description must not exceed 5,000 characters."),
  rentAmountMinor: z
    .number()
    .int("Monthly rent must be a whole number of poisha.")
    .min(0, "Monthly rent cannot be negative."),
  address: z.string().trim().min(1, "Address is required.").max(500, "Address must not exceed 500 characters."),
  location: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([
      z
        .number()
        .min(-180, "Longitude must be between -180 and 180.")
        .max(180, "Longitude must be between -180 and 180."),
      z.number().min(-90, "Latitude must be between -90 and 90.").max(90, "Latitude must be between -90 and 90."),
    ]),
  }),
  type: propertyTypeSchema,
  bedrooms: z
    .number()
    .int("Bedrooms must be a whole number.")
    .min(0, "Bedrooms cannot be negative.")
    .max(100, "Bedrooms must not exceed 100."),
  bathrooms: z.number().min(0, "Bathrooms cannot be negative.").max(100, "Bathrooms must not exceed 100."),
  amenities: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  media: z
    .array(
      z
        .object({
          publicId: z.string().trim().min(1).max(500),
          version: z.number().int().min(1),
        })
        .strict(),
    )
    .max(20, "A listing can include at most 20 images.")
    .optional(),
  viewingSlots: propertyViewingSlotsDraftSchema.optional(),
});

export type PropertyDraftDto = z.infer<typeof propertyDraftSchema>;

export const validationDetailSchema = z.object({
  field: z.string().min(1),
  message: z.string().min(1),
});

export type ValidationDetailDto = z.infer<typeof validationDetailSchema>;

export const cursorPaginationSchema = z.object({
  nextCursor: z.string().min(1).nullable(),
  limit: z.number().int().min(1).max(100),
});

export type CursorPaginationDto = z.infer<typeof cursorPaginationSchema>;

export const responseMetaSchema = z
  .object({
    pagination: cursorPaginationSchema.optional(),
    requestId: z.string().min(1).optional(),
  })
  .strict();

export type ResponseMetaDto = z.infer<typeof responseMetaSchema>;

export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z
    .object({
      data,
      meta: responseMetaSchema.optional(),
    })
    .strict();
}

export interface SuccessEnvelopeDto<TData> {
  data: TData;
  meta?: ResponseMetaDto;
}

export const errorEnvelopeSchema = z
  .object({
    error: z
      .object({
        code: z.string().min(1),
        message: z.string().min(1),
        details: z.array(validationDetailSchema).default([]),
        requestId: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type ErrorEnvelopeDto = z.infer<typeof errorEnvelopeSchema>;

/**
 * Normalizes a Client/House Owner phone number to E.164.
 *
 * Accepts the forms people actually type — `+8801712345678`, `8801712345678`, `01712345678`, with spaces, dashes or
 * brackets — and always yields `+<country><number>`. A bare national number that is not a Bangladesh mobile number
 * is rejected so a wrong country is never guessed.
 */
export function normalizeUserPhoneNumber(input: string): string {
  const compact = input.trim().replace(/[\s\-().]/g, "");
  if (/^01\d{9}$/.test(compact)) return `+88${compact}`;
  if (/^8801\d{9}$/.test(compact)) return `+${compact}`;
  return compact;
}

export const userPhoneNumberSchema = z
  .string()
  .max(32, "Enter a valid phone number.")
  .transform(normalizeUserPhoneNumber)
  .pipe(
    z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a valid phone number, for example 01712345678 or +8801712345678."),
  );

export const publicUserSchema = z
  .object({
    id: idSchema,
    email: z.string().email(),
    name: z.string().min(1),
    role: userRoleSchema,
    status: userStatusSchema,
    emailVerifiedAt: isoDateTimeSchema.nullable(),
    verificationStatus: verificationStatusSchema.nullable(),
    /** The account's own phone number (E.164); Clients and House Owners only. */
    phoneNumber: z.string().nullable(),
    /** Set when staff confirmed this exact number during identity verification. */
    phoneVerifiedAt: isoDateTimeSchema.nullable(),
    permissions: z.array(adminPermissionSchema),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type PublicUserDto = z.infer<typeof publicUserSchema>;

export const adminAccountSchema = z
  .object({
    id: idSchema,
    email: z.string().email(),
    name: z.string().min(1),
    status: userStatusSchema,
    permissions: z.array(adminPermissionSchema),
    invitationPending: z.boolean(),
    invitationExpiresAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type AdminAccountDto = z.infer<typeof adminAccountSchema>;

const e164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Use E.164 format, for example +8801712345678.");

export const agentProfileSchema = z
  .object({
    id: idSchema,
    employeeCode: z.string().min(1),
    displayName: z.string().min(1),
    email: z.string().email().nullable(),
    phone: e164PhoneSchema.nullable(),
    whatsappPhone: e164PhoneSchema.nullable(),
    complete: z.boolean(),
    status: agentStatusSchema,
    available: z.boolean(),
    revision: z.number().int().min(0),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type AgentProfileDto = z.infer<typeof agentProfileSchema>;

export const createAgentProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    email: z
      .string()
      .trim()
      .email()
      .max(320)
      .transform((value) => value.toLowerCase()),
    phone: userPhoneNumberSchema,
    whatsappPhone: userPhoneNumberSchema,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export type CreateAgentProfileDto = z.infer<typeof createAgentProfileSchema>;

export const updateAgentProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    email: z
      .string()
      .trim()
      .email()
      .max(320)
      .transform((value) => value.toLowerCase())
      .optional(),
    phone: userPhoneNumberSchema.optional(),
    whatsappPhone: userPhoneNumberSchema.optional(),
    status: agentStatusSchema.optional(),
    available: z.boolean().optional(),
    expectedRevision: z.number().int().min(0),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .refine(
    ({ displayName, email, phone, whatsappPhone, status, available }) =>
      [displayName, email, phone, whatsappPhone, status, available].some((value) => value !== undefined),
    { message: "At least one Agent field must be changed." },
  );

export type UpdateAgentProfileDto = z.infer<typeof updateAgentProfileSchema>;

export const authTokenPairSchema = z
  .object({
    accessToken: z.string().min(1),
    expiresAt: isoDateTimeSchema,
  })
  .strict();

export const authSessionSchema = z
  .object({
    user: publicUserSchema,
    tokens: authTokenPairSchema,
  })
  .strict();

export type AuthSessionDto = z.infer<typeof authSessionSchema>;

/**
 * Token pair returned by mobile authentication endpoints.
 *
 * Unlike {@link authTokenPairSchema}, this includes the raw `refreshToken`
 * because the mobile client must persist it in the platform secure store
 * (iOS Keychain / Android Keystore). The web client never receives a raw
 * refresh token in the response body — it uses an HttpOnly cookie instead.
 */
export const mobileAuthTokenPairSchema = z
  .object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    expiresAt: isoDateTimeSchema,
  })
  .strict();

/** Full session response for POST /auth/mobile/login and POST /auth/mobile/refresh. */
export const mobileAuthSessionSchema = z
  .object({
    user: publicUserSchema,
    tokens: mobileAuthTokenPairSchema,
  })
  .strict();

export type MobileAuthTokenPairDto = z.infer<typeof mobileAuthTokenPairSchema>;
export type MobileAuthSessionDto = z.infer<typeof mobileAuthSessionSchema>;

export const moneySchema = z
  .object({
    currency: currencyCodeSchema,
    amountMinor: z.number().int().min(0),
  })
  .strict();

export const geoPointSchema = z
  .object({
    type: z.literal("Point"),
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  })
  .strict();

export const addressCandidateSchema = z
  .object({
    displayName: z.string().min(1),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    boundingBox: z
      .tuple([
        z.number().min(-90).max(90), // min latitude (South)
        z.number().min(-90).max(90), // max latitude (North)
        z.number().min(-180).max(180), // min longitude (West)
        z.number().min(-180).max(180), // max longitude (East)
      ])
      .optional(),
  })
  .strict();

export type AddressCandidateDto = z.infer<typeof addressCandidateSchema>;

export const geocodeQuerySchema = z
  .object({
    address: z.string().trim().min(3).max(200),
  })
  .strict();

export type GeocodeQueryDto = z.infer<typeof geocodeQuerySchema>;

export const geocodeResponseSchema = successEnvelopeSchema(
  z
    .object({
      candidates: z.array(addressCandidateSchema),
    })
    .strict(),
);

export type GeocodeResponseDto = z.infer<typeof geocodeResponseSchema>;

export const publicPropertySchema = z
  .object({
    id: idSchema,
    ownerId: idSchema,
    title: z.string().min(1),
    description: z.string().min(1),
    rent: moneySchema,
    address: z.string().min(1),
    location: geoPointSchema,
    type: propertyTypeSchema,
    status: propertyStatusSchema,
    bedrooms: z.number().int().min(0),
    bathrooms: z.number().min(0),
    amenities: z.array(z.string().min(1)),
    imageUrls: z.array(z.string().url()),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type PublicPropertyDto = z.infer<typeof publicPropertySchema>;

export const publicVisitRequestSchema = z
  .object({
    id: idSchema,
    propertyId: idSchema,
    ownerId: idSchema,
    clientId: idSchema,
    status: visitStatusSchema,
    viewingSlotId: idSchema.nullable().optional(),
    viewingSlotSeatReleasedAt: isoDateTimeSchema.nullable().optional(),
    dateConfirmedAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type PublicVisitRequestDto = z.infer<typeof publicVisitRequestSchema>;

export const visitAvailabilityWindowSchema = z
  .object({
    startAt: isoDateTimeSchema,
    endAt: isoDateTimeSchema,
  })
  .strict()
  .refine((window) => new Date(window.endAt).getTime() > new Date(window.startAt).getTime(), {
    message: "Availability end must be after its start.",
    path: ["endAt"],
  });

export const visitAvailabilityUpdateSchema = z
  .object({
    timezone: z.string().trim().min(1).max(100),
    windows: z.array(visitAvailabilityWindowSchema).min(2).max(5),
    expectedRevision: z.number().int().min(0),
  })
  .strict();

export type VisitAvailabilityWindowDto = z.infer<typeof visitAvailabilityWindowSchema>;
export type VisitAvailabilityUpdateDto = z.infer<typeof visitAvailabilityUpdateSchema>;

export const publicDealSchema = z
  .object({
    id: idSchema,
    propertyId: idSchema,
    ownerId: idSchema,
    clientId: idSchema,
    successfulVisitId: idSchema,
    status: dealStatusSchema,
    /** The single amount the Client pays: the whole agreed rent, split into commission and Owner payout. */
    agreedRent: moneySchema,
    commissionAmount: moneySchema,
    ownerPayoutAmount: moneySchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict();

export type PublicDealDto = z.infer<typeof publicDealSchema>;

export const publicNotificationSchema = z
  .object({
    id: idSchema,
    recipientId: idSchema,
    type: notificationTypeSchema,
    title: z.string().min(1),
    body: z.string().min(1),
    route: z.string().min(1).nullable(),
    readAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict();

export type PublicNotificationDto = z.infer<typeof publicNotificationSchema>;

export const DASHBOARD_METRIC_KEYS = [
  "UNREAD_NOTIFICATIONS",
  "MY_TOTAL_PROPERTIES",
  "MY_ACTIVE_PROPERTIES",
  "MY_ACTIVE_VISITS",
  "MY_UPCOMING_VISITS",
  "MY_ACTIVE_DEALS",
  "PENDING_VERIFICATIONS",
  "PENDING_PROPERTIES",
  "ACTIVE_VISITS",
  "AWAITING_PAYMENT_DEALS",
] as const;

export const dashboardMetricKeySchema = z.enum(DASHBOARD_METRIC_KEYS);
export type DashboardMetricKey = z.infer<typeof dashboardMetricKeySchema>;

export const dashboardOverviewSchema = z
  .object({
    role: userRoleSchema,
    metrics: z
      .array(
        z
          .object({
            key: dashboardMetricKeySchema,
            value: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(DASHBOARD_METRIC_KEYS.length),
    recentNotifications: z.array(publicNotificationSchema).max(5),
  })
  .strict();

export type DashboardOverviewDto = z.infer<typeof dashboardOverviewSchema>;

export const healthResponseSchema = successEnvelopeSchema(
  z
    .object({
      application: z.literal(APP_NAME),
      version: z.literal(API_VERSION),
      service: z.literal("api"),
      status: healthStatusSchema,
      timestamp: isoDateTimeSchema,
    })
    .strict(),
);

export type HealthResponseDto = z.infer<typeof healthResponseSchema>;

export const versionResponseSchema = successEnvelopeSchema(
  z
    .object({
      application: z.literal(APP_NAME),
      version: z.literal(API_VERSION),
    })
    .strict(),
);

export type VersionResponseDto = z.infer<typeof versionResponseSchema>;
