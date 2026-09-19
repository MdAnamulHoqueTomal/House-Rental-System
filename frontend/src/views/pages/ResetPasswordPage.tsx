/**
 * Password-reset completion page.
 *
 * The view renders controller-provided state only; password validation and API
 * interaction live in useResetPasswordController.
 */

import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import type { UseFormRegisterReturn } from "react-hook-form";

import { useResetPasswordController } from "../../controllers/auth/use-reset-password-controller";
import { AuthLayout } from "../layouts/AuthLayout";

/** Renders the password-reset form, invalid-link guidance, or completion state. */
export function ResetPasswordPage() {
  const { pageState, register, onSubmit, errors, isSubmitting, serverError } = useResetPasswordController();

  if (pageState === "invalid-token") {
    return (
      <AuthLayout title="Reset link unavailable" subtitle="This password reset link is missing or invalid.">
        <ResetNotice
          icon={<AlertCircle className="h-8 w-8" style={{ color: "var(--color-error)" }} />}
          title="Request a new link"
          message="For your security, reset links can only be used once and expire after one hour."
          linkTo="/forgot-password"
          linkText="Request password reset"
        />
      </AuthLayout>
    );
  }

  if (pageState === "success") {
    return (
      <AuthLayout
        title="Password updated"
        subtitle="Your password has been reset and all previous sessions were signed out."
      >
        <ResetNotice
          icon={<CheckCircle2 className="h-8 w-8" style={{ color: "var(--color-success)" }} />}
          title="You are all set"
          message="Sign in with your new password to continue."
          linkTo="/login"
          linkText="Continue to login"
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="Use at least 8 characters and keep it private.">
      {serverError && (
        <div
          className="mb-5 rounded-lg border px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--color-error-bg)",
            borderColor: "var(--color-error)",
            color: "var(--color-error)",
          }}
          role="alert"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <PasswordField
          id="reset-password"
          label="New password"
          error={errors.password?.message}
          autoComplete="new-password"
          registration={register("password")}
        />
        <PasswordField
          id="reset-confirm-password"
          label="Confirm new password"
          error={errors.confirmPassword?.message}
          autoComplete="new-password"
          registration={register("confirmPassword")}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all disabled:opacity-60"
          style={{ backgroundColor: "var(--color-primary)", color: "#F8FAFC" }}
        >
          <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" />
          {isSubmitting ? "Updating password…" : "Update password"}
        </button>
      </form>

      <p className="mt-8 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
        <Link
          className="font-medium underline-offset-2 hover:underline"
          style={{ color: "var(--color-accent)" }}
          to="/login"
        >
          Back to login
        </Link>
      </p>
    </AuthLayout>
  );
}

interface PasswordFieldProps {
  id: string;
  label: string;
  error: string | undefined;
  autoComplete: "new-password";
  registration: UseFormRegisterReturn;
}

/** Renders one accessible new-password input with its matching validation message. */
function PasswordField({ id, label, error, autoComplete, registration }: PasswordFieldProps) {
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-base font-semibold" htmlFor={id} style={{ color: "var(--color-text)" }}>
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        className="w-full rounded border bg-transparent px-5 py-3 text-sm outline-none transition"
        style={{ borderColor: error ? "var(--color-error)" : "var(--color-border)", color: "var(--color-text)" }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        {...registration}
      />
      {error && (
        <p id={errorId} className="text-xs" style={{ color: "var(--color-error)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

interface ResetNoticeProps {
  icon: React.ReactNode;
  title: string;
  message: string;
  linkTo: string;
  linkText: string;
}

/** Renders a centered informational state for expired, invalid, and completed reset flows. */
function ResetNotice({ icon, title, message, linkTo, linkText }: ResetNoticeProps) {
  return (
    <div
      className="rounded-lg border px-5 py-6 text-center"
      style={{ backgroundColor: "white", borderColor: "var(--color-border)" }}
    >
      <div
        className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full"
        style={{ backgroundColor: "var(--color-surface)" }}
      >
        {icon}
      </div>
      <h2 className="mb-2 text-lg font-medium" style={{ color: "var(--color-text)" }}>
        {title}
      </h2>
      <p className="mb-6 text-sm" style={{ color: "var(--color-text-muted)" }}>
        {message}
      </p>
      <Link
        className="flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all"
        style={{ backgroundColor: "var(--color-primary)", color: "#F8FAFC" }}
        to={linkTo}
      >
        {linkText}
      </Link>
    </div>
  );
}
