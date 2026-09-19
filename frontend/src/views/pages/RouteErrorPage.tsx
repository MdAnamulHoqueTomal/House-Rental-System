import { isRouteErrorResponse, Link, useRouteError } from "react-router-dom";

/** Last-resort route boundary that prevents render failures from becoming a blank screen. */
export function RouteErrorPage() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] px-6 text-[var(--color-text)]">
      <section
        className="max-w-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center lg:p-12"
        role="alert"
      >
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">
          {notFound ? "Page not found" : "Something went wrong"}
        </p>
        <h1 className="mt-4 font-serif text-5xl">
          {notFound ? "This page does not exist." : "The page could not be displayed."}
        </h1>
        <p className="mt-4 leading-7 text-[var(--color-text-subtle)]">
          {notFound
            ? "The address may be incorrect or the page may have moved."
            : "Your session is safe. Refresh the page or return home and try again."}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {!notFound ? (
            <button
              type="button"
              className="border border-[var(--color-primary)] px-5 py-3 text-sm"
              onClick={() => window.location.reload()}
            >
              Refresh page
            </button>
          ) : null}
          <Link to="/" className="bg-[var(--color-primary)] px-5 py-3 text-sm text-white">
            Return home
          </Link>
        </div>
      </section>
    </main>
  );
}
