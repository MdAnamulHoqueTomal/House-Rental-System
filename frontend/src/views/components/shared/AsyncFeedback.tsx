import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

interface LoadingProps {
  label?: string;
  compact?: boolean;
}

/** Shared accessible loading treatment for routes, session restoration, and compact mutations. */
export function LoadingIndicator({ label = "Loading…", compact = false }: LoadingProps) {
  return (
    <div
      className={compact ? "inline-flex items-center gap-2" : "flex min-h-[18rem] items-center justify-center"}
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-3 text-sm text-[var(--color-text-subtle)]">
        <LoaderCircle className="motion-safe:animate-spin" size={compact ? 16 : 22} aria-hidden="true" />
        {label}
      </span>
    </div>
  );
}

/** Reusable recoverable async error that preserves clear hierarchy and keyboard access. */
export function AsyncError({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <section
      className="border border-[var(--color-error)] bg-[var(--color-error-bg)] p-6 text-[var(--color-error)]"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 shrink-0" size={20} aria-hidden="true" />
        <div>
          <h2 className="font-serif text-2xl">{title}</h2>
          <p className="mt-2 text-sm leading-6">{message}</p>
          {onRetry ? (
            <button
              type="button"
              className="mt-4 inline-flex items-center gap-2 border border-current px-4 py-2 text-sm"
              onClick={onRetry}
            >
              <RefreshCw size={15} aria-hidden="true" /> Try again
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Geometry-preserving premium skeleton block; animation respects reduced-motion preferences. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`luxury-skeleton ${className}`} aria-hidden="true" />;
}

/** Stable property-grid placeholder that avoids layout shifts while results load. */
export function PropertyGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Searching reviewed homes">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)]">
          <Skeleton className="aspect-[4/3]" />
          <div className="space-y-4 p-6">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      ))}
      <span className="sr-only">Searching reviewed homes…</span>
    </div>
  );
}
