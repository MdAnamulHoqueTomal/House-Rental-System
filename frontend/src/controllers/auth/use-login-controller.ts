/**
 * Login page controller hook.
 *
 * Composes:
 * - React Hook Form for form state and validation.
 * - Zod schema for client-side validation (mirrors backend validation).
 * - TanStack Query mutation for the login API call.
 * - Access token store update on success.
 * - Navigation to the dashboard on success.
 *
 * @module use-login-controller
 */

import { useCallback } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { accessTokenStore } from "../../models/auth/access-token.store";
import { loginUser } from "../../models/api/auth.api";
import { useAuthContext } from "../../app/AuthContext";

/** Client-side Zod schema matching the backend loginSchema (Zod v4). */
const loginFormSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required.").max(128),
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

/** The shape returned by useLoginController. */
export interface LoginControllerState {
  /** React Hook Form register function. */
  register: ReturnType<typeof useForm<LoginFormValues>>["register"];
  /** Form submission handler to attach to `<form onSubmit={...}>`. */
  handleSubmit: ReturnType<typeof useForm<LoginFormValues>>["handleSubmit"];
  /** Field-level validation errors. */
  errors: ReturnType<typeof useForm<LoginFormValues>>["formState"]["errors"];
  /** True while the login request is in flight. */
  isSubmitting: boolean;
  /** Server-side error message, or null. */
  serverError: string | null;
  /** Submits the login form. */
  onSubmit: (values: LoginFormValues) => Promise<void>;
}

/**
 * Provides all state and actions needed by the LoginPage view.
 * Calls the login API, stores the access token, updates context, and navigates.
 *
 * @returns {@link LoginControllerState}
 */
export function useLoginController(): LoginControllerState {
  const navigate = useNavigate();
  const { setUser } = useAuthContext();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
  });

  const mutation = useMutation({
    mutationFn: loginUser,
    onSuccess(data) {
      accessTokenStore.set(data.tokens.accessToken);
      setUser(data.user);
      void navigate("/dashboard");
    },
    onError(error: unknown) {
      const message = (error as { error?: { message?: string } })?.error?.message ?? "Login failed. Please try again.";
      setError("root", { message });
    },
  });

  const onSubmit = useCallback(
    async (values: LoginFormValues) => {
      await mutation.mutateAsync(values);
    },
    [mutation],
  );

  return {
    register,
    handleSubmit,
    errors,
    isSubmitting: mutation.isPending,
    serverError: errors.root?.message ?? null,
    onSubmit,
  };
}
