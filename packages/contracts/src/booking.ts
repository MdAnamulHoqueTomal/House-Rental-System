import { z } from "zod";

export const clientBookingIntentSchema = z
  .object({
    expectedVisitRevision: z.number().int().min(0),
  })
  .strict();

export type ClientBookingIntentDto = z.infer<typeof clientBookingIntentSchema>;

export const PROPERTY_ALREADY_BOOKED_ERROR = {
  status: 409,
  code: "PROPERTY_ALREADY_BOOKED",
  message: "Sorry, this property is no longer available. Another client has already booked it.",
} as const;
