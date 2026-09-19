/**
 * Controller for the email verification page.
 *
 * Reads the ?token query parameter on mount and automatically calls the
 * verifyEmail endpoint. Manages the 4 distinct UI states:
 * - verifying: request is in flight
 * - success: token was valid, email is verified
 * - error: token was invalid/expired, prompt to resend
 * - no-token: URL has no token, prompt to resend
 *
 * @module use-verify-email-controller
 */

import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { verifyEmail, resendVerificationEmail } from "../../models/api/auth.api";

export type VerifyEmailState = "verifying" | "success" | "error" | "no-token";

const resendSchema = z.object({
  email: z.string().min(1, "Email is required.").email("Please enter a valid email address."),
});

type ResendFormValues = z.infer<typeof resendSchema>;

export function useVerifyEmailController() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  // Determine initial state
  const [pageState, setPageState] = useState<VerifyEmailState>(token ? "verifying" : "no-token");
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Use a ref to prevent strict-mode double firing of the verification mutation
  const hasAttemptedVerification = useRef(false);

  // Verification mutation (runs automatically on mount if token exists)
  const verifyMutation = useMutation({
    mutationFn: (t: string) => verifyEmail(t),
    onSuccess: () => {
      setPageState("success");
    },
    onError: (error: Error) => {
      setVerifyError(error.message || "Invalid or expired verification link.");
      setPageState("error");
    },
  });

  // Automatically trigger verification on mount
  useEffect(() => {
    if (token && pageState === "verifying" && !hasAttemptedVerification.current) {
      hasAttemptedVerification.current = true;
      verifyMutation.mutate(token);
    }
  }, [token, pageState, verifyMutation]);

  // Resend form setup
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<ResendFormValues>({
    resolver: zodResolver(resendSchema),
    defaultValues: { email: "" },
  });

  // Resend mutation (triggered manually by the form)
  const resendMutation = useMutation({
    mutationFn: (email: string) => resendVerificationEmail(email),
    onSuccess: () => {
      reset(); // Clear the form on success
    },
  });

  const onResendSubmit = handleSubmit((data) => {
    resendMutation.mutate(data.email);
  });

  return {
    pageState,
    verifyError,
    resendForm: {
      register,
      onSubmit: onResendSubmit,
      errors,
      isSubmitting: isSubmitting || resendMutation.isPending,
      successMessage: resendMutation.isSuccess ? "Verification link sent! Please check your email." : null,
      errorMessage: resendMutation.isError ? (resendMutation.error as Error).message : null,
    },
  };
}
