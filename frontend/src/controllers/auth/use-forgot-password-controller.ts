import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { forgotPassword } from "../../models/api/auth.api";

const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, "Email is required.").email("Please enter a valid email address."),
});

type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export function useForgotPasswordController() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const mutation = useMutation({
    mutationFn: (email: string) => forgotPassword(email),
    // We swallow errors here because we don't want to expose if an email exists or not
    // on a forgot password flow (security best practice).
    // We just show a success message either way.
  });

  const onSubmit = handleSubmit((data) => {
    mutation.mutate(data.email);
  });

  return {
    register,
    onSubmit,
    errors,
    isSubmitting: mutation.isPending,
    isSuccess: mutation.isSuccess || mutation.isError, // Fake success even on error
  };
}
