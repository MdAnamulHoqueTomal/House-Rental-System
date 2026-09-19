import { z } from "zod";

import { PLATFORM_POLICY } from "./platform-policy.js";

const MINUTE_MS = 60_000;

export const VIEWING_SLOT_STATUSES = ["OPEN", "CLOSED"] as const;
export const VISIT_TIME_PROPOSAL_STATUSES = ["PENDING", "ACCEPTED", "REJECTED", "SUPERSEDED", "EXPIRED"] as const;
export const VISIT_TIME_PROPOSAL_ACTIONS = ["ACCEPT", "REJECT", "COUNTER"] as const;

export type ViewingSlotStatus = (typeof VIEWING_SLOT_STATUSES)[number];
export type VisitTimeProposalStatus = (typeof VISIT_TIME_PROPOSAL_STATUSES)[number];
export type VisitTimeProposalAction = (typeof VISIT_TIME_PROPOSAL_ACTIONS)[number];

export const viewingSlotStatusSchema = z.enum(VIEWING_SLOT_STATUSES);
export const visitTimeProposalStatusSchema = z.enum(VISIT_TIME_PROPOSAL_STATUSES);
export const visitTimeProposalActionSchema = z.enum(VISIT_TIME_PROPOSAL_ACTIONS);

const identifierSchema = z.string().trim().min(1).max(200);
const instantSchema = z.string().datetime({ offset: true });
const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(isIanaTimezone, "Timezone must be a valid IANA timezone.");

const scheduledWindowShape = {
  startAt: instantSchema,
  endAt: instantSchema,
  timezone: timezoneSchema,
};

export const viewingSlotInputSchema = z
  .object({
    ...scheduledWindowShape,
    capacity: z
      .number()
      .int()
      .min(PLATFORM_POLICY.viewingSlots.minimumCapacity)
      .max(PLATFORM_POLICY.viewingSlots.maximumCapacity),
  })
  .strict()
  .superRefine(validateScheduledWindow);

export const propertyViewingSlotsDraftSchema = z
  .array(viewingSlotInputSchema)
  .min(PLATFORM_POLICY.viewingSlots.minimumPerListing)
  .max(PLATFORM_POLICY.viewingSlots.maximumPerListing)
  .superRefine((slots, context) => {
    const ordered = slots
      .map((slot, index) => ({ ...slot, index }))
      .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));

    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1];
      const current = ordered[index];
      if (previous && current && Date.parse(current.startAt) < Date.parse(previous.endAt)) {
        context.addIssue({
          code: "custom",
          message: "Viewing slots for a property must not overlap.",
          path: [current.index, "startAt"],
        });
      }
    }
  });

export type ViewingSlotInputDto = z.infer<typeof viewingSlotInputSchema>;
export type PropertyViewingSlotsDraftDto = z.infer<typeof propertyViewingSlotsDraftSchema>;

export const viewingSlotSelectionSchema = z
  .object({
    slotId: identifierSchema,
    expectedSlotRevision: z.number().int().min(0),
  })
  .strict();

export type ViewingSlotSelectionDto = z.infer<typeof viewingSlotSelectionSchema>;

export const ownerViewingSlotCreateSchema = viewingSlotInputSchema.and(
  z
    .object({
      expectedScheduleRevision: z.number().int().min(0),
    })
    .strict(),
);

export const ownerViewingSlotUpdateSchema = viewingSlotInputSchema.and(
  z
    .object({
      expectedSlotRevision: z.number().int().min(0),
      expectedScheduleRevision: z.number().int().min(0),
    })
    .strict(),
);

export const closeViewingSlotSchema = z
  .object({
    expectedSlotRevision: z.number().int().min(0),
    expectedScheduleRevision: z.number().int().min(0),
  })
  .strict();

export const publicViewingSlotSchema = z
  .object({
    id: identifierSchema,
    startAt: instantSchema,
    endAt: instantSchema,
    timezone: timezoneSchema,
    capacity: z.number().int().positive(),
    remainingCapacity: z.number().int().nonnegative(),
    revision: z.number().int().nonnegative(),
  })
  .strict();

export const ownerViewingSlotSchema = publicViewingSlotSchema
  .extend({
    status: viewingSlotStatusSchema,
    reservedCount: z.number().int().nonnegative(),
  })
  .strict();

export type OwnerViewingSlotCreateDto = z.infer<typeof ownerViewingSlotCreateSchema>;
export type OwnerViewingSlotUpdateDto = z.infer<typeof ownerViewingSlotUpdateSchema>;
export type CloseViewingSlotDto = z.infer<typeof closeViewingSlotSchema>;
export type PublicViewingSlotDto = z.infer<typeof publicViewingSlotSchema>;
export type OwnerViewingSlotDto = z.infer<typeof ownerViewingSlotSchema>;

const visitTimeProposalWindowSchema = z.object(scheduledWindowShape).strict().superRefine(validateScheduledWindow);

export const visitTimeProposalInputSchema = z
  .object({
    ...scheduledWindowShape,
    expectedVisitRevision: z.number().int().min(0),
  })
  .strict()
  .superRefine(validateScheduledWindow);

const proposalReasonSchema = z
  .string()
  .trim()
  .min(PLATFORM_POLICY.alternateTime.reasonMinimumLength)
  .max(PLATFORM_POLICY.alternateTime.reasonMaximumLength);

export const visitTimeProposalResponseSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("ACCEPT"),
      expectedProposalRevision: z.number().int().min(0),
      expectedVisitRevision: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      action: z.literal("REJECT"),
      reason: proposalReasonSchema,
      expectedProposalRevision: z.number().int().min(0),
      expectedVisitRevision: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      action: z.literal("COUNTER"),
      reason: proposalReasonSchema,
      proposal: visitTimeProposalWindowSchema,
      expectedProposalRevision: z.number().int().min(0),
      expectedVisitRevision: z.number().int().min(0),
    })
    .strict(),
]);

export type VisitTimeProposalInputDto = z.infer<typeof visitTimeProposalInputSchema>;
export type VisitTimeProposalResponseDto = z.infer<typeof visitTimeProposalResponseSchema>;

function validateScheduledWindow(window: { startAt: string; endAt: string }, context: z.RefinementCtx): void {
  const duration = Date.parse(window.endAt) - Date.parse(window.startAt);
  const minimum = PLATFORM_POLICY.viewingSlots.minimumDurationMinutes * MINUTE_MS;
  const maximum = PLATFORM_POLICY.viewingSlots.maximumDurationMinutes * MINUTE_MS;
  if (duration < minimum || duration > maximum) {
    context.addIssue({
      code: "custom",
      message: `Viewing time must be ${PLATFORM_POLICY.viewingSlots.minimumDurationMinutes}–${PLATFORM_POLICY.viewingSlots.maximumDurationMinutes} minutes.`,
      path: ["endAt"],
    });
  }
}

function isIanaTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
