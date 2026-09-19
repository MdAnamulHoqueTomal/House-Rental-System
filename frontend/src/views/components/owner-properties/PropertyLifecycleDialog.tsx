import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { Archive, RotateCcw, X } from "lucide-react";

import type {
  OwnerPropertyLifecycleAction,
  OwnerPropertyViewModel,
} from "../../../controllers/properties/use-owner-properties-controller";

interface PropertyLifecycleDialogProps {
  /** The requested action and owned listing, or null while the dialog is closed. */
  candidate: { action: OwnerPropertyLifecycleAction; property: OwnerPropertyViewModel } | null;
  /** Whether the lifecycle request is currently in flight. */
  isPending: boolean;
  /** Safe action error returned by the controller. */
  error: string | null;
  /** Closes the dialog without changing the listing. */
  onCancel: () => void;
  /** Confirms the requested lifecycle transition. */
  onConfirm: () => void;
}

/** Accessible confirmation dialog for Owner archive and restore-to-draft transitions. */
export function PropertyLifecycleDialog({
  candidate,
  isPending,
  error,
  onCancel,
  onConfirm,
}: PropertyLifecycleDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!candidate) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [candidate]);

  if (!candidate) return null;

  const isArchive = candidate.action === "ARCHIVE";
  const title = `${isArchive ? "Archive" : "Restore"} “${candidate.property.title}”?`;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !isPending) {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;

    const focusableElements = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([disabled])") ?? [],
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements.at(-1);
    if (!firstElement || !lastElement) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault();
      lastElement.focus();
    } else if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault();
      firstElement.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[color-mix(in_srgb,var(--color-text)_45%,transparent)] p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={isPending}
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">Listing visibility</p>
            <h2 id={titleId} className="mt-2 break-words font-serif text-3xl [overflow-wrap:anywhere]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--color-border)] disabled:opacity-50"
            aria-label="Close property action confirmation"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <p id={descriptionId} className="mt-5 text-sm leading-6 text-[var(--color-text-muted)]">
          {isArchive
            ? "This removes the listing from public search and its public page. You can restore it later as a private draft, then edit and submit it for review again."
            : "This returns the listing to a private draft and uses one listing slot. It will stay hidden until you edit it, submit it, and an authorized reviewer approves it again."}
        </p>
        {error ? (
          <p
            className="mt-4 break-words border border-[var(--color-error)] bg-[var(--color-error-bg)] p-3 text-sm text-[var(--color-error)] [overflow-wrap:anywhere]"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="min-h-12 border border-[var(--color-primary)] px-4 text-sm disabled:opacity-50"
          >
            {isArchive ? "Keep listing" : "Keep archived"}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className={`inline-flex min-h-12 items-center justify-center gap-2 px-4 text-sm text-white disabled:opacity-60 ${
              isArchive ? "bg-[var(--color-error)]" : "bg-[var(--color-primary)]"
            }`}
          >
            {isArchive ? <Archive size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
            {isPending ? (isArchive ? "Archiving…" : "Restoring…") : isArchive ? "Archive listing" : "Restore as draft"}
          </button>
        </div>
      </div>
    </div>
  );
}
