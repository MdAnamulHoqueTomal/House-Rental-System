/**
 * NotFoundPage — 404 error page in the platform brand style.
 *
 * Shown for any unmatched route. Provides a clear recovery path back to home.
 * Follows the brand palette strictly — no arbitrary colors.
 */

import { Link } from "react-router-dom";
import { APP_NAME } from "@rental/contracts";

/**
 * 404 Not Found page.
 * Rendered by the router catch-all route (`path: "*"`).
 */
export function NotFoundPage() {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-4 py-16 text-center"
      style={{ backgroundColor: "var(--color-bg)" }}
    >
      {/* Brand mark */}
      <div className="mb-8 flex items-center gap-3">
        <img src="/images/resu-logo.svg" alt="" className="h-10 w-auto" />
        <span className="font-serif text-2xl tracking-[0.22em]" style={{ color: "var(--color-primary)" }}>
          {APP_NAME}
        </span>
      </div>

      {/* Error code */}
      <p
        className="mb-2 font-serif text-8xl font-bold leading-none"
        style={{ color: "var(--color-border)" }}
        aria-hidden="true"
      >
        404
      </p>

      <h1 className="mb-3 text-2xl font-semibold font-serif" style={{ color: "var(--color-primary)" }}>
        Page not found
      </h1>

      <p className="mb-8 max-w-sm text-sm" style={{ color: "var(--color-text-muted)" }}>
        The page you're looking for doesn't exist or has been moved. Let's get you back on track.
      </p>

      <Link
        to="/"
        id="not-found-go-home"
        className="inline-flex min-h-11 items-center justify-center rounded-lg px-8 text-sm font-medium transition-all"
        style={{
          backgroundColor: "var(--color-primary)",
          color: "var(--color-accent-light)",
        }}
      >
        Back to home
      </Link>
    </main>
  );
}
