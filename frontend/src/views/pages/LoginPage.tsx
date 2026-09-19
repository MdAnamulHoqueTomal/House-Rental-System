/**
 * LoginPage — professional authentication form following the platform brand palette.
 *
 * Architecture: pure view — all logic delegated to useLoginController.
 */

import { Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { useLoginController } from "../../controllers/auth/use-login-controller";
import { AuthLayout } from "../layouts/AuthLayout";

/**
 * The platform login page.
 *
 * Renders the credential form within the unified AuthLayout, delegates all state and actions to
 * `useLoginController`.
 */
export function LoginPage() {
  const { register, handleSubmit, errors, isSubmitting, serverError, onSubmit } = useLoginController();
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthLayout title="Welcome back" subtitle="Enter your email and password to login">
      {/* Server error banner */}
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
        {/* Email */}
        <div className="flex flex-col gap-2">
          <label htmlFor="login-email" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="your@email.com"
            className="w-full rounded bg-transparent border px-5 py-3 text-sm outline-none transition"
            style={{
              borderColor: errors.email ? "var(--color-error)" : "#D6CCC2",
              color: "var(--color-text)",
            }}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="login-email-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.email.message}
            </p>
          )}
        </div>

        {/* Password */}
        <div className="flex flex-col gap-2">
          <label htmlFor="login-password" className="text-base font-semibold" style={{ color: "var(--color-text)" }}>
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="********"
              className="w-full rounded bg-transparent border px-5 py-3 pr-12 text-sm outline-none transition font-mono tracking-widest"
              style={{
                borderColor: errors.password ? "var(--color-error)" : "#D6CCC2",
                color: "var(--color-text)",
              }}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "login-password-error" : undefined}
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
            <p id="login-password-error" className="text-xs" style={{ color: "var(--color-error)" }}>
              {errors.password.message}
            </p>
          )}
        </div>

        {/* Actions row: Remember me & Forgot password */}
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <input
              id="remember-me"
              name="remember-me"
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-[var(--color-primary)] focus:ring-[var(--color-primary)]"
            />
            <label htmlFor="remember-me" className="ml-2 block text-base" style={{ color: "#84796B" }}>
              Remember me
            </label>
          </div>

          <div className="text-sm">
            <Link to="/forgot-password" className="font-medium hover:underline" style={{ color: "#706541" }}>
              Forgot password
            </Link>
          </div>
        </div>

        {/* Submit */}
        <button
          id="login-submit"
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
              Signing in…
            </>
          ) : (
            "Login"
          )}
        </button>
      </form>

      {/* Footer link */}
      <p className="mt-8 text-center text-sm" style={{ color: "var(--color-text-muted)" }}>
        Don't have an account?{" "}
        <Link
          to="/register"
          className="font-medium underline-offset-2 hover:underline"
          style={{ color: "var(--color-accent)" }}
        >
          Create account
        </Link>
      </p>
    </AuthLayout>
  );
}
