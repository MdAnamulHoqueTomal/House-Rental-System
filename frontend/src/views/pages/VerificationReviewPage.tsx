import { CheckCircle2, ExternalLink, FileText, RefreshCw, ShieldCheck, XCircle } from "lucide-react";

import { useVerificationReviewController } from "../../controllers/verification/use-verification-review-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

/** Authorized staff workspace for reviewing pending private identity-verification cases. */
export function VerificationReviewPage() {
  const { queue, documents, review, selectedCase, rejectionReason, setRejectionReason, actionError, openCase, decide } =
    useVerificationReviewController();
  const documentsLoaded = documents.isSuccess && (documents.data?.documents.length ?? 0) > 0;

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Staff operations</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-6 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">Verification queue</h1>
            <p className="mt-3 max-w-2xl text-[var(--color-text-subtle)]">
              Review private identity documents carefully. Access is audited and document links expire after five
              minutes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void queue.refetch()}
            disabled={queue.isFetching}
            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-60"
          >
            <RefreshCw size={15} />
            Refresh queue
          </button>
        </div>

        {queue.isLoading ? <LoadingIndicator label="Loading pending verification cases…" /> : null}
        {queue.isError && (
          <div className="mt-10">
            <AsyncError
              title="The verification queue could not be loaded."
              message="Confirm this account has USER_VERIFICATION permission, then try again."
              onRetry={() => void queue.refetch()}
            />
          </div>
        )}
        {queue.isSuccess && queue.data.verificationCases.length === 0 && (
          <div className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
            <CheckCircle2 className="mx-auto text-[var(--color-accent)]" size={30} />
            <p className="mt-3 font-serif text-2xl">No cases are waiting for review.</p>
          </div>
        )}
        {queue.isSuccess && (
          <div className="mt-6 flex flex-wrap gap-3 text-sm text-[var(--color-text-subtle)]">
            <span className="border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2">
              {queue.data.total} actionable pending case{queue.data.total === 1 ? "" : "s"}
            </span>
            {queue.data.integrityExceptionCount > 0 && (
              <span className="border border-[var(--color-error)] px-3 py-2 text-[var(--color-error)]" role="alert">
                {queue.data.integrityExceptionCount} case{queue.data.integrityExceptionCount === 1 ? "" : "s"} require
                an operator integrity review and are excluded from decisions.
              </span>
            )}
          </div>
        )}

        {queue.isSuccess && queue.data.verificationCases.length > 0 && (
          <div className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px]">
            <section className="space-y-4" aria-label="Pending verification cases">
              {queue.data.verificationCases.map((verificationCase) => (
                <article
                  key={verificationCase.id}
                  className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">
                        {verificationCase.applicant.role.replaceAll("_", " ")} · {verificationCase.documentCount}{" "}
                        document
                        {verificationCase.documentCount === 1 ? "" : "s"}
                      </p>
                      <h2 className="mt-2 font-serif text-3xl">{verificationCase.applicant.name}</h2>
                      <p className="mt-1 text-sm text-[var(--color-text-subtle)]">{verificationCase.applicant.email}</p>
                      <p className="mt-1 text-sm text-[var(--color-text-subtle)]">
                        Phone:{" "}
                        {verificationCase.phoneNumber ?? "not provided (submitted before phone numbers were required)"}
                      </p>
                      <p className="mt-3 text-sm text-[var(--color-text-subtle)]">
                        Submitted {new Date(verificationCase.submittedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCase(verificationCase)}
                      className="flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white"
                    >
                      <FileText size={15} />
                      Review documents
                    </button>
                  </div>
                </article>
              ))}
            </section>

            <aside className="h-fit border border-[var(--color-border)] bg-[var(--color-surface)] p-6 xl:sticky xl:top-8">
              {!selectedCase && (
                <p className="text-sm text-[var(--color-text-subtle)]">
                  Select a case to request its private documents.
                </p>
              )}
              {selectedCase && (
                <>
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-1 text-[var(--color-accent)]" />
                    <div>
                      <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">Private review</p>
                      <h2 className="mt-1 font-serif text-2xl">{selectedCase.applicant.name}</h2>
                    </div>
                  </div>

                  {documents.isLoading ? <LoadingIndicator compact label="Issuing temporary document links…" /> : null}
                  {documents.isError && (
                    <p className="mt-6 text-sm text-[var(--color-error)]" role="alert">
                      Private documents could not be loaded. Refresh the queue and try again.
                    </p>
                  )}
                  {documents.isSuccess && (
                    <div className="mt-6 space-y-3">
                      {documents.data.documents.map((document, index) => (
                        <a
                          key={document.id}
                          href={document.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm hover:border-[var(--color-primary)]"
                        >
                          <span>Private document {index + 1}</span>
                          <ExternalLink size={15} aria-hidden="true" />
                        </a>
                      ))}
                      <p className="text-xs text-[var(--color-text-subtle)]">
                        Links expire {new Date(documents.data.expiresAt).toLocaleTimeString()} and must not be copied or
                        shared.
                      </p>
                    </div>
                  )}

                  <div className="mt-8 border-t border-[var(--color-border)] pt-6">
                    <label className="block text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
                      Rejection reason (required only when rejecting)
                      <textarea
                        value={rejectionReason}
                        onChange={(event) => setRejectionReason(event.target.value)}
                        maxLength={500}
                        className="mt-2 min-h-24 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm normal-case tracking-normal"
                      />
                    </label>
                    {actionError && (
                      <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
                        {actionError}
                      </p>
                    )}
                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => decide("REJECTED")}
                        disabled={!documentsLoaded || review.isPending}
                        className="flex items-center justify-center gap-2 border border-[var(--color-error)] px-3 py-3 text-sm text-[var(--color-error)] disabled:opacity-50"
                      >
                        <XCircle size={16} /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => decide("APPROVED")}
                        disabled={!documentsLoaded || review.isPending}
                        className="flex items-center justify-center gap-2 bg-[var(--color-primary)] px-3 py-3 text-sm text-white disabled:opacity-50"
                      >
                        <CheckCircle2 size={16} /> Approve
                      </button>
                    </div>
                  </div>
                </>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
