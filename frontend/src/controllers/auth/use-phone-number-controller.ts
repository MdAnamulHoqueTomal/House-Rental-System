/**
 * Phone-number editing controller for Clients and House Owners.
 *
 * The number is confirmed by staff during identity verification, so saving one never marks it verified — and
 * changing it on an approved account sends the account back to unverified. This hook exposes that consequence so
 * the view can warn before the change is saved.
 *
 * @module use-phone-number-controller
 */

import { zodResolver } from "@hookform/resolvers/zod";
import { userPhoneNumberSchema } from "@rental/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useAuthContext } from "../../app/AuthContext";
import { ApiRequestError } from "../../models/api/api-client";
import { updatePhoneNumber } from "../../models/api/auth.api";
import { queryKeys } from "../../models/query-keys";

const phoneFormSchema = z.object({
  phoneNumber: z.string().superRefine((value, context) => {
    const parsed = userPhoneNumberSchema.safeParse(value);
    if (!parsed.success) {
      context.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Enter a valid phone number." });
    }
  }),
});

type PhoneFormValues = z.infer<typeof phoneFormSchema>;

export interface PhoneNumberControllerState {
  user: ReturnType<typeof useAuthContext>["user"];
  register: ReturnType<typeof useForm<PhoneFormValues>>["register"];
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  errors: ReturnType<typeof useForm<PhoneFormValues>>["formState"]["errors"];
  isPending: boolean;
  isEditing: boolean;
  /** True when saving a different number would send an approved account back to unverified. */
  requiresReverification: boolean;
  startEditing(): void;
  cancelEditing(): void;
  successMessage: string | null;
  errorMessage: string | null;
}

export function phoneNumberErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    switch (error.error.code) {
      case "PHONE_CHANGE_BLOCKED_PENDING_REVIEW":
        return "Your identity verification is awaiting review. You can change your phone number after the decision.";
      case "PROFILE_UPDATE_CONFLICT":
        return "Your profile changed in another session. Refresh before saving again.";
      case "FORBIDDEN":
        return "Only Clients and House Owners have a phone number.";
      default:
        return error.error.message;
    }
  }
  return "Your phone number could not be saved. Review the number and try again.";
}

export function usePhoneNumberController(): PhoneNumberControllerState {
  const { user, setUser } = useAuthContext();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [wasReverified, setWasReverified] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PhoneFormValues>({
    resolver: zodResolver(phoneFormSchema),
    defaultValues: { phoneNumber: user?.phoneNumber ?? "" },
  });

  const mutation = useMutation({
    mutationFn: (values: PhoneFormValues) => {
      if (!user) throw new Error("Your session is unavailable. Refresh and sign in again.");
      return updatePhoneNumber(userPhoneNumberSchema.parse(values.phoneNumber), user.updatedAt);
    },
    onSuccess: async (updatedUser) => {
      setUser(updatedUser);
      queryClient.setQueryData(queryKeys.auth.me(), updatedUser);
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.all() });
      setIsEditing(false);
    },
  });

  const requiresReverification = user?.verificationStatus === "APPROVED";

  const onSubmit = handleSubmit((values) => {
    mutation.reset();
    const changed = userPhoneNumberSchema.parse(values.phoneNumber) !== user?.phoneNumber;
    setWasReverified(requiresReverification && changed);
    mutation.mutate(values);
  });

  const startEditing = () => {
    reset({ phoneNumber: user?.phoneNumber ?? "" });
    mutation.reset();
    setIsEditing(true);
  };
  const cancelEditing = () => {
    reset({ phoneNumber: user?.phoneNumber ?? "" });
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
    requiresReverification,
    startEditing,
    cancelEditing,
    successMessage: mutation.isSuccess
      ? wasReverified
        ? "Phone number saved. Because it changed, submit your identity verification again so staff can confirm it."
        : "Phone number saved. Staff will confirm it when they review your identity verification."
      : null,
    errorMessage: mutation.isError ? phoneNumberErrorMessage(mutation.error) : null,
  };
}
