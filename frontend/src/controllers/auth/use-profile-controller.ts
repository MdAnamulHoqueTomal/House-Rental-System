/**
 * Self-service profile editing controller hook (PCR-08).
 *
 * Composes:
 * - React Hook Form for display name form state and inline validation.
 * - TanStack Query mutation for the PATCH /auth/profile API call.
 * - Query cache invalidation so the Navbar and /auth/me pick up the new name immediately.
 *
 * @module use-profile-controller
 */

import { useEffect, useState } from "react";
import type React from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { updateProfile } from "../../models/api/auth.api";
import { queryKeys } from "../../models/query-keys";
import { useAuthContext } from "../../app/AuthContext";

/** Client-side validation matches the backend updateProfileSchema. */
const profileFormSchema = z.object({
  displayName: z
    .string()
    .min(2, "Display name must be at least 2 characters.")
    .max(120, "Display name must not exceed 120 characters.")
    .trim(),
});

type ProfileFormValues = z.infer<typeof profileFormSchema>;

/** Shape returned by useProfileController. */
export interface ProfileControllerState {
  /** Current authenticated user or null if unauthenticated. */
  user: ReturnType<typeof useAuthContext>["user"];
  /** React Hook Form register function. */
  register: ReturnType<typeof useForm<ProfileFormValues>>["register"];
  /** Form submit handler — attach to `<form onSubmit={...}>`. */
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  /** Field-level validation errors. */
  errors: ReturnType<typeof useForm<ProfileFormValues>>["formState"]["errors"];
  /** True while the PATCH request is in flight. */
  isPending: boolean;
  /** Whether the editable form is currently open. */
  isEditing: boolean;
  startEditing(): void;
  cancelEditing(): void;
  /** Non-null while the mutation has not been reset after a success. */
  successMessage: string | null;
  /** Non-null when the API returned an error. */
  errorMessage: string | null;
}

export function useProfileController(): ProfileControllerState {
  const { user, setUser } = useAuthContext();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { displayName: user?.name ?? "" },
  });

  // Keep the form pre-populated when the user context resolves asynchronously.
  useEffect(() => {
    if (user?.name) reset({ displayName: user.name });
  }, [user?.name, reset]);

  const mutation = useMutation({
    mutationFn: (values: ProfileFormValues) => {
      if (!user) throw new Error("Your session is unavailable. Refresh and sign in again.");
      return updateProfile(values.displayName, user.updatedAt);
    },
    onSuccess: async (updatedUser) => {
      // Propagate the new name into every cached /auth/me consumer.
      setUser(updatedUser);
      queryClient.setQueryData(queryKeys.auth.me(), updatedUser);
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.all() });
      setIsEditing(false);
    },
  });

  const onSubmit = handleSubmit((values) => {
    mutation.reset();
    mutation.mutate(values);
  });

  const successMessage = mutation.isSuccess ? "Your display name has been updated." : null;
  const errorMessage = mutation.isError
    ? mutation.error instanceof Error && mutation.error.message.includes("changed")
      ? "Your profile changed in another session. Refresh before saving again."
      : "Your display name could not be updated. Review the value and try again."
    : null;

  const startEditing = () => {
    reset({ displayName: user?.name ?? "" });
    mutation.reset();
    setIsEditing(true);
  };
  const cancelEditing = () => {
    reset({ displayName: user?.name ?? "" });
    mutation.reset();
    setIsEditing(false);
  };

  return {
    user,
    register,
    onSubmit,
    errors,
    isPending: mutation.isPending,
    isEditing,
    startEditing,
    cancelEditing,
    successMessage,
    errorMessage,
  };
}
