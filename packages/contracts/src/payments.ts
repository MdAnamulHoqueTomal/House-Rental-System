import { z } from "zod";

export const paymentInitiationSchema = z
  .object({
    expectedDealRevision: z.number().int().min(0),
    idempotencyKey: z.string().trim().min(16).max(128),
  })
  .strict();

export type PaymentInitiationDto = z.infer<typeof paymentInitiationSchema>;
