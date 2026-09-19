import {
  VISIT_STATUSES,
  visitAvailabilityUpdateSchema,
  visitTimeProposalInputSchema,
  visitTimeProposalResponseSchema,
} from "@rental/contracts";
import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identifier is invalid.");
const reasonSchema = z
  .string()
  .trim()
  .min(3, "A reason must be at least 3 characters.")
  .max(500, "A reason cannot exceed 500 characters.");
const moneyMinorSchema = z.number().int().positive().max(1_000_000_000_000);

export const createVisitRequestSchema = z
  .object({
    propertyId: objectIdSchema,
    slotId: objectIdSchema.optional(),
    expectedSlotRevision: z.number().int().min(0).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.slotId === undefined) !== (value.expectedSlotRevision === undefined)) {
      context.addIssue({
        code: "custom",
        path: [value.slotId === undefined ? "slotId" : "expectedSlotRevision"],
        message: "Viewing-slot identifier and revision must be provided together.",
      });
    }
  });
export const updateVisitAvailabilitySchema = visitAvailabilityUpdateSchema;
export const createVisitTimeProposalSchema = visitTimeProposalInputSchema;
export const respondVisitTimeProposalSchema = visitTimeProposalResponseSchema;

export const visitStaffQueueQuerySchema = z
  .object({
    status: z.enum(VISIT_STATUSES).optional(),
  })
  .strict();

export const confirmVisitDateSchema = z
  .object({
    scheduledFor: z.string().datetime({ offset: true }),
    expectedAvailabilityRevision: z.number().int().min(0),
    reason: reasonSchema,
  })
  .strict();

export const confirmVisitTimeSchema = z
  .object({
    scheduledFor: z.string().datetime({ offset: true }),
    expectedAvailabilityRevision: z.number().int().min(0),
  })
  .strict();

export const assignVisitAgentSchema = z
  .object({
    agentProfileId: objectIdSchema,
    expectedAssignmentRevision: z.number().int().min(0).default(0),
    reason: reasonSchema,
  })
  .strict();

export const reassignVisitAgentSchema = z
  .object({
    agentProfileId: objectIdSchema,
    expectedAssignmentRevision: z.number().int().min(0),
    reason: reasonSchema,
  })
  .strict();

export const markVisitVisitedSchema = z.object({ reason: reasonSchema }).strict();

export const recordVisitOutcomeSchema = z
  .object({
    outcome: z.enum(["DEAL_SUCCESSFUL", "DEAL_FAILED"]),
    reason: reasonSchema,
    agreedRentAmountMinor: moneyMinorSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.outcome === "DEAL_SUCCESSFUL") {
      if (value.agreedRentAmountMinor === undefined) {
        context.addIssue({
          code: "custom",
          path: ["agreedRentAmountMinor"],
          message: "Agreed rent is required for a successful Deal.",
        });
      }
    } else if (value.agreedRentAmountMinor !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["outcome"],
        message: "Financial terms are allowed only for a successful Deal.",
      });
    }
  });
