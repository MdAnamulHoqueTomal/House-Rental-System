import { propertyDraftSchema, propertyViewingSlotsDraftSchema } from "@rental/contracts";
import { z } from "zod";

/** Validates a new owner property draft. */
export const createPropertySchema = propertyDraftSchema.extend({ viewingSlots: propertyViewingSlotsDraftSchema });
/** Allows edits only to owner-controlled listing content. */
export const updatePropertySchema = propertyDraftSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "At least one field is required.");
/** Requires recorded owner acceptance before submitting or resubmitting a listing. */
export const submitPropertySchema = z.object({ termsAccepted: z.literal(true) });
const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Timezone must be a valid IANA timezone.");
export const schedulePropertyAvailabilitySchema = z
  .object({
    availableFrom: z.string().datetime({ offset: true }),
    timezone: ianaTimezoneSchema,
    expectedAvailabilityRevision: z.number().int().min(0),
  })
  .strict();
export const relistPropertySchema = z.object({ expectedAvailabilityRevision: z.number().int().min(0) }).strict();
/** Validates an authorized moderation decision. */
export const moderatePropertySchema = z
  .object({
    action: z.enum(["APPROVE", "REJECT"]),
    reason: z
      .string()
      .trim()
      .min(3, "A moderation reason must be at least 3 characters.")
      .max(500, "A moderation reason cannot exceed 500 characters.")
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (["REJECT", "FLAG"].includes(value.action) && !value.reason)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "A moderation reason is required." });
  });

const moderationReasonSchema = z
  .string()
  .trim()
  .min(10, "A safety-review reason must be at least 10 characters.")
  .max(500, "A safety-review reason cannot exceed 500 characters.");

/** Requires a clear reason for an immediate public-listing fraud flag. */
export const flagPropertySchema = z.object({ reason: moderationReasonSchema }).strict();

/** Bounds Super Admin fraud-queue pagination to predictable query costs. */
export const flaggedPropertyQueueQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(25),
  })
  .strict();

/** Requires an explicit final disposition and operator reason. */
export const resolveFlaggedPropertySchema = z
  .object({ action: z.enum(["RESTORE", "ARCHIVE"]), reason: moderationReasonSchema })
  .strict();
