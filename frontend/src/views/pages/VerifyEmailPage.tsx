/**
 * VerifyEmailPage — Handles email verification and resending links.
 *
 * Architecture: pure view — all logic delegated to useVerifyEmailController.
 */

import { Link } from "react-router-dom";
import { Mail, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";

import { useVerifyEmailController } from "../../controllers/auth/use-verify-email-controller";
import { AuthLayout } from "../layouts/AuthLayout";

/**
 * Page component for email verification.
 * Automatically attempts to verify if `?token=` is present.
 * Shows distinct UI states based on success, error, loading, or missing token.
 */
export function VerifyEmailPage() {
  const { pageState, verifyError, resendForm } = useVerifyEmailController();
  const { register, onSubmit, errors, isSubmitting, successMessage, errorMessage } = resendForm;

  // Render the appropriate state content
  let content: React.ReactNode;

  if (pageState === "verifying") {
    content = (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <RefreshCw className="mb-4 h-12 w-12 animate-spin" style={{ color: "var(--color-primary)" }} />
        <h2 className="mb-2 text-xl font-semibold" style={{ color: "var(--color-text)" }}>
          Verifying your email
        </h2>
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
          Please wait a moment while we confirm your email address.
        </p>
      </div>
    );
  } else if (pageState === "success") {
    content = (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <div
          className="mb-6 flex h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: "var(--color-success-bg)" }}
        >
          <CheckCircle2 className="h-8 w-8" style={{ color: "var(--color-success)" }} />
        </div>
        <h2 className="mb-2 text-xl font-semibold" style={{ color: "var(--color-text)" }}>
          Email Verified!
        </h2>
        <p className="mb-8 text-sm" style={{ color: "var(--color-text-muted)" }}>
          Your email address has been successfully verified. You can now access your account.
        </p>
        <Link
          to="/login"
          className="flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all"
          style={{ backgroundColor: "var(--color-primary)", color: "#F8FAFC" }}
        >
          Continue to Login
        </Link>
      </div>
    );
  } else {
    // "error" or "no-token" states — show resend form
    content = (
      <div className="flex flex-col">
        {pageState === "error" && (
          <div
            className="mb-6 rounded-lg border p-4 text-center"
            style={{
              backgroundColor: "var(--color-error-bg)",
              borderColor: "var(--color-error)",
            }}
          >
            <AlertCircle className="mx-auto mb-2 h-8 w-8" style={{ color: "var(--color-error)" }} />
            <h3 className="mb-1 font-medium" style={{ color: "var(--color-error)" }}>
              Verification Failed
            </h3>
            <p className="text-sm" style={{ color: "var(--color-error)" }}>
              {verifyError}
            </p>
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <label htmlFor="resend-email" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
              Email address
            </label>
            <input
              id="resend-email"
              type="email"
              autoComplete="email"
              placeholder="your@email.com"
              className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition"
              style={{
                borderColor: errors.email ? "var(--color-error)" : "#D6CCC2",
                color: "var(--color-text)",
              }}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "resend-email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <p id="resend-email-error" className="text-xs" style={{ color: "var(--color-error)" }}>
                {errors.email.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="relative flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all disabled:opacity-60"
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
            {isSubmitting ? "Sending…" : "Resend Link"}
          </button>

          {successMessage && (
            <p className="text-center text-sm" style={{ color: "var(--color-success)" }}>
              {successMessage}
            </p>
          )}
          {errorMessage && (
            <p className="text-center text-sm" style={{ color: "var(--color-error)" }}>
              {errorMessage}
            </p>
          )}
        </form>
      </div>
    );
  }

  return (
    <AuthLayout
      title={pageState === "success" ? "All set!" : "Verify Email"}
      subtitle={
        pageState === "success"
          ? "Your account is now verified."
          : "We need to verify your email address to secure your account."
      }
    >
      {content}

      {/* Footer link (only show if not success) */}
      {pageState !== "success" && (
        <p className="mt-8 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
          <Link
            to="/login"
            className="font-medium underline-offset-2 hover:underline"
            style={{ color: "var(--color-accent)" }}
          >
            Back to login
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
