/**
 * Register page controller hook.
 *
 * Composes:
 * - React Hook Form for form state and validation.
 * - Zod schema for client-side validation (mirrors backend registerSchema).
 * - TanStack Query mutation for the register API call.
 * - Navigation to /login with a success message on registration completion.
 *
 * @module use-register-controller
 */

import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { registerUser } from "../../models/api/auth.api";

/** Client-side Zod schema matching the backend registerSchema (Zod v4). */
const registerFormSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(320),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(120, "Display name must not exceed 120 characters."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must not exceed 128 characters."),
  role: z.enum(["HOUSE_OWNER", "CLIENT"] as const, {
    message: "Please select a role.",
  }),
});

type RegisterFormValues = z.infer<typeof registerFormSchema>;

/** The shape returned by useRegisterController. */
export interface RegisterControllerState {
  /** React Hook Form register function. */
  register: ReturnType<typeof useForm<RegisterFormValues>>["register"];
  /** React Hook Form handleSubmit. */
  handleSubmit: ReturnType<typeof useForm<RegisterFormValues>>["handleSubmit"];
  /** Field-level validation errors. */
  errors: ReturnType<typeof useForm<RegisterFormValues>>["formState"]["errors"];
  /** React Hook Form watch — used for controlled role radio buttons. */
  watch: ReturnType<typeof useForm<RegisterFormValues>>["watch"];
  /** React Hook Form setValue — used for programmatic role selection. */
  setValue: ReturnType<typeof useForm<RegisterFormValues>>["setValue"];
  /** True while the register request is in flight. */
  isSubmitting: boolean;
  /** Server-side error message, or null. */
  serverError: string | null;
  /** True when registration succeeded (shows confirmation message). */
  isSuccess: boolean;
  /** Submits the registration form. */
  onSubmit: (values: RegisterFormValues) => Promise<void>;
}

/**
 * Provides all state and actions needed by the RegisterPage view.
 *
 * @returns {@link RegisterControllerState}
 */
export function useRegisterController(): RegisterControllerState {
  const navigate = useNavigate();
  const [isSuccess, setIsSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
    setError,
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { role: "CLIENT" },
  });

  const mutation = useMutation({
    mutationFn: registerUser,
    onSuccess() {
      setIsSuccess(true);
      // Navigate to login after 3 seconds to let the user read the success message
      setTimeout(() => {
        void navigate("/login");
      }, 3000);
    },
    onError(error: unknown) {
      const code = (error as { error?: { code?: string; message?: string } })?.error?.code;
      const message =
        (error as { error?: { message?: string } })?.error?.message ?? "Registration failed. Please try again.";

      if (code === "EMAIL_ALREADY_REGISTERED") {
        setError("email", { message: "This email address is already registered." });
      } else {
        setError("root", { message });
      }
    },
  });

  const onSubmit = useCallback(
    async (values: RegisterFormValues) => {
      await mutation.mutateAsync(values);
    },
    [mutation],
  );

  return {
    register,
    handleSubmit,
    watch,
    setValue,
    errors,
    isSubmitting: mutation.isPending,
    serverError: errors.root?.message ?? null,
    isSuccess,
    onSubmit,
  };
}
