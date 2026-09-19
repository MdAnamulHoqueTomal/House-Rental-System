import { z } from "zod";

/** Accepts only opaque IDs issued after a private Cloudinary document was server-verified. */
export const submitVerificationCaseSchema = z.object({
  documentUploadIds: z
    .array(z.string().trim().min(1).max(100))
    .min(1, "Submit at least one verification document.")
    .max(10, "Submit at most 10 verification documents."),
});

/** Validates an authorized final verification decision. */
export const reviewVerificationCaseSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
    rejectionReason: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((value, context) => {
    if (value.status === "REJECTED" && !value.rejectionReason) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message: "A rejection reason is required.",
      });
    }
    if (value.status === "APPROVED" && value.rejectionReason) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message: "An approved case cannot have a rejection reason.",
      });
    }
  });
