/**
 * ForgotPasswordPage — Request a password reset link.
 *
 * Architecture: pure view — all logic delegated to useForgotPasswordController.
 */

import { Link } from "react-router-dom";
import { Mail, ArrowLeft, CheckCircle2 } from "lucide-react";

import { useForgotPasswordController } from "../../controllers/auth/use-forgot-password-controller";
import { AuthLayout } from "../layouts/AuthLayout";

/**
 * Renders the forgot password email form or success state.
 */
export function ForgotPasswordPage() {
  const { register, onSubmit, errors, isSubmitting, isSuccess } = useForgotPasswordController();

  if (isSuccess) {
    return (
      <AuthLayout title="Check your email" subtitle="We've sent you a password reset link.">
        <div
          className="rounded-lg border px-5 py-6 text-center"
          style={{
            backgroundColor: "white",
            borderColor: "var(--color-border)",
          }}
        >
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: "var(--color-success-bg)" }}
          >
            <CheckCircle2 className="h-6 w-6" style={{ color: "var(--color-success)" }} />
          </div>
          <h3 className="mb-2 text-lg font-medium" style={{ color: "var(--color-text)" }}>
            Link sent
          </h3>
          <p className="text-sm mb-6" style={{ color: "var(--color-text-muted)" }}>
            If an account exists for that email, we have sent password reset instructions.
          </p>
          <Link
            to="/login"
            className="flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all"
            style={{ backgroundColor: "var(--color-primary)", color: "#F8FAFC" }}
          >
            Back to login
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your email to receive a reset link.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="forgot-email" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Email address
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="your@email.com"
            className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition"
            style={{
              borderColor: errors.email ? "var(--color-error)" : "#D6CCC2",
              color: "var(--color-text)",
            }}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "forgot-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="forgot-email-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.email.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="relative mt-2 flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all disabled:opacity-60"
          style={{ backgroundColor: "var(--color-primary)", color: "#F8FAFC" }}
        >
          {isSubmitting ? (
            <span
              className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
              style={{ borderColor: "rgba(255,255,255,0.4)", borderTopColor: "white" }}
            />
          ) : (
            <Mail className="mr-2 h-4 w-4" />
          )}
          {isSubmitting ? "Sending…" : "Send reset link"}
        </button>
      </form>

      <p className="mt-8 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
        <Link
          to="/login"
          className="inline-flex items-center font-medium underline-offset-2 hover:underline"
          style={{ color: "var(--color-accent)" }}
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to login
        </Link>
      </p>
    </AuthLayout>
  );
}
