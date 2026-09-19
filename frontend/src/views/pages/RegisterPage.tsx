/**
 * RegisterPage — professional registration form.
 *
 * Architecture: pure view — all logic delegated to useRegisterController.
 */

import { Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { useRegisterController } from "../../controllers/auth/use-register-controller";
import { AuthLayout } from "../layouts/AuthLayout";

/**
 * Renders the multi-step registration form.
 */
export function RegisterPage() {
  const { register, handleSubmit, errors, isSubmitting, serverError, onSubmit, isSuccess } = useRegisterController();
  const [showPassword, setShowPassword] = useState(false);

  // Success state view
  if (isSuccess) {
    return (
      <AuthLayout title="Check your email" subtitle="We've sent you a verification link.">
        <div
          className="rounded-lg border px-5 py-6 text-center"
          style={{
            backgroundColor: "white",
            borderColor: "var(--color-border)",
          }}
        >
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: "var(--color-success-bg)", color: "var(--color-success)" }}
          >
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h3 className="mb-2 text-lg font-medium" style={{ color: "var(--color-text)" }}>
            Verification required
          </h3>
          <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
            Please click the link in the email we just sent to activate your account. You can close this window.
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create Account" subtitle="Join the platform to manage properties or rentals">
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

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        {/* Full Name */}
        <div className="flex flex-col gap-2">
          <label htmlFor="register-name" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Full Name
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            placeholder="John Doe"
            className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition"
            style={{
              borderColor: errors.displayName ? "var(--color-error)" : "#D6CCC2",
              color: "var(--color-text)",
            }}
            aria-invalid={!!errors.displayName}
            aria-describedby={errors.displayName ? "register-name-error" : undefined}
            {...register("displayName")}
          />
          {errors.displayName && (
            <p id="register-name-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.displayName.message}
            </p>
          )}
        </div>

        {/* Email */}
        <div className="flex flex-col gap-2">
          <label htmlFor="register-email" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Email
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="your@email.com"
            className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition"
            style={{
              borderColor: errors.email ? "var(--color-error)" : "#D6CCC2",
              color: "var(--color-text)",
            }}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "register-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="register-email-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.email.message}
            </p>
          )}
        </div>

        {/* Password */}
        <div className="flex flex-col gap-2">
          <label htmlFor="register-password" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Password
          </label>
          <div className="relative">
            <input
              id="register-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="********"
              className="w-full rounded bg-transparent border px-5 py-3 pr-12 text-sm outline-none transition font-mono tracking-widest"
              style={{
                borderColor: errors.password ? "var(--color-error)" : "#D6CCC2",
                color: "var(--color-text)",
              }}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "register-password-error" : undefined}
              {...register("password")}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 flex items-center pr-4"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <Eye className="h-4 w-4 text-gray-500" /> : <EyeOff className="h-4 w-4 text-gray-500" />}
            </button>
          </div>
          {errors.password && (
            <p id="register-password-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.password.message}
            </p>
          )}
        </div>

        {/* Role Selection */}
        <div className="flex flex-col gap-2">
          <label htmlFor="register-role" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Account Type
          </label>
          <select
            id="register-role"
            className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition appearance-none"
            style={{
              borderColor: errors.role ? "var(--color-error)" : "#D6CCC2",
              color: "var(--color-text)",
            }}
            aria-invalid={!!errors.role}
            aria-describedby={errors.role ? "register-role-error" : undefined}
            {...register("role")}
          >
            <option value="CLIENT">Tenant / Client</option>
            <option value="HOUSE_OWNER">House Owner</option>
          </select>
          {errors.role && (
            <p id="register-role-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.role.message}
            </p>
          )}
        </div>

        {/* Submit */}
        <button
          id="register-submit"
          type="submit"
          disabled={isSubmitting}
          className="relative mt-2 flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-medium transition-all disabled:opacity-60"
          style={{
            backgroundColor: "var(--color-primary)",
            color: "#F8FAFC",
          }}
        >
          {isSubmitting ? (
            <>
              <span
                className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: "rgba(255,255,255,0.4)", borderTopColor: "white" }}
                aria-hidden="true"
              />
              Creating account…
            </>
          ) : (
            "Register"
          )}
        </button>
      </form>

      <p className="mt-8 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
        Already have an account?{" "}
        <Link
          to="/login"
          className="font-medium underline-offset-2 hover:underline"
          style={{ color: "var(--color-accent)" }}
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
