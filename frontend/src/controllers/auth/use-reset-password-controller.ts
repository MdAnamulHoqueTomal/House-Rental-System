/**
 * Controller for the password-reset page.
 *
 * Owns query-string token extraction, form validation, reset mutation, and the
 * distinct missing-token, form, success, and error states consumed by the view.
 */

import { useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { resetPassword } from "../../models/api/auth.api";

const resetPasswordFormSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must not exceed 128 characters."),
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine(({ password, confirmPassword }) => password === confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

/** States that determine the reset-password page's visible content. */
export type ResetPasswordPageState = "form" | "success" | "invalid-token";

/**
 * Supplies view-ready state and handlers for resetting a password from an email link.
 *
 * @returns Reset form state, validation, mutation state, and safe user-facing errors.
 */
export function useResetPasswordController() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const hasValidTokenShape = /^[0-9a-f]{64}$/.test(token);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const mutation = useMutation({
    mutationFn: (password: string) => resetPassword(token, password),
    onError: () => {
      setError("root", {
        message: "This password reset link is invalid, expired, or has already been used.",
      });
    },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!hasValidTokenShape) {
      setError("root", { message: "This password reset link is invalid or incomplete." });
      return;
    }

    await mutation.mutateAsync(password);
  });

  const pageState: ResetPasswordPageState = !hasValidTokenShape
    ? "invalid-token"
    : mutation.isSuccess
      ? "success"
      : "form";

  return {
    pageState,
    register,
    onSubmit,
    errors,
    isSubmitting: mutation.isPending,
    serverError: errors.root?.message ?? null,
  };
}
