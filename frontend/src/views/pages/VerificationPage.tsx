import { CheckCircle2, FileUp, Phone, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

import { useAuthContext } from "../../app/AuthContext";
import { useVerificationController } from "../../controllers/verification/use-verification-controller";

/** Private applicant verification screen; documents use a dedicated Cloudinary private-upload flow. */
export function VerificationPage() {
  const { documents, error, cases, submit, choose, isUploading, uploadProgress, cancelUpload } =
    useVerificationController();
  const { user } = useAuthContext();
  const latest = cases.data?.verificationCases[0];
  const phoneNumber = user?.phoneNumber ?? null;
  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Identity verification</p>
        <h1 className="mt-3 font-serif text-5xl">A safer rental experience.</h1>
        <p className="mt-4 max-w-2xl text-[var(--color-text-subtle)]">
          Your documents are uploaded privately, never shown in property galleries, and reviewed only by authorized
          platform staff.
        </p>
        {cases.isLoading ? (
          <p className="mt-8 text-sm text-[var(--color-text-subtle)]" role="status">
            Loading your verification status…
          </p>
        ) : null}
        {cases.isError ? (
          <p
            className="mt-8 border border-[var(--color-error)] bg-[var(--color-error-bg)] p-4 text-sm text-[var(--color-error)]"
            role="alert"
          >
            Your verification status could not be loaded. Refresh the page and try again.
          </p>
        ) : null}
        {latest && (
          <div className="mt-8 flex items-center gap-3 border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <CheckCircle2 className="text-[var(--color-accent)]" />
            <div>
              <p className="font-serif text-xl">Current status: {latest.status}</p>
              {latest.rejectionReason && (
                <p className="mt-1 text-sm text-[var(--color-text-subtle)]">{latest.rejectionReason}</p>
              )}
            </div>
          </div>
        )}
        <section
          className="mt-8 flex gap-4 border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
          aria-labelledby="verification-phone-heading"
        >
          <Phone className="mt-1 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
          <div>
            <h2 id="verification-phone-heading" className="font-serif text-xl">
              Your phone number
            </h2>
            {phoneNumber ? (
              <p className="mt-1 text-sm text-[var(--color-text-subtle)]">
                <span className="font-medium text-[var(--color-text)]">{phoneNumber}</span> — staff will confirm this
                number when they review your documents.{" "}
                <Link to="/profile" className="underline">
                  Change it on your profile
                </Link>
                {" before submitting."}
              </p>
            ) : (
              <p className="mt-1 text-sm text-[var(--color-error)]" role="alert">
                Add your phone number on your profile before submitting documents — it is required for verification.{" "}
                <Link to="/profile" className="underline">
                  Add phone number
                </Link>
              </p>
            )}
          </div>
        </section>
        <section className="mt-10 border border-[var(--color-border)] bg-[var(--color-surface)] p-6 lg:p-10">
          <div className="flex gap-4">
            <ShieldCheck className="mt-1 text-[var(--color-accent)]" />
            <div>
              <h2 className="font-serif text-3xl">Submit documents</h2>
              <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
                Upload one to ten clear identity documents. Files are encrypted/private at the provider and excluded
                from all public API responses.
              </p>
            </div>
          </div>
          <label className="mt-8 flex cursor-pointer flex-col items-center justify-center border border-dashed border-[var(--color-accent)] bg-[var(--color-bg)] px-6 py-10 text-center">
            <FileUp size={26} />
            <span className="mt-3 text-sm">Choose a private document</span>
            <span className="mt-1 text-xs text-[var(--color-text-subtle)]">JPEG, PNG, WebP · 10 MB maximum</span>
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={isUploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void choose(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
          <p className="mt-4 text-sm text-[var(--color-text-subtle)]" role="status" aria-live="polite">
            {isUploading
              ? `Uploading private document… ${uploadProgress}%`
              : `${documents.length} private document${documents.length === 1 ? "" : "s"} ready`}
          </p>
          {isUploading ? (
            <div className="mt-3 space-y-2">
              <div
                className="h-1.5 overflow-hidden bg-[var(--color-border)]"
                role="progressbar"
                aria-label="Private document upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={uploadProgress}
              >
                <div className="h-full bg-[var(--color-accent)]" style={{ width: `${uploadProgress}%` }} />
              </div>
              <button type="button" className="text-xs underline" onClick={cancelUpload}>
                Cancel upload
              </button>
            </div>
          ) : null}
          {error && (
            <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">
              {error}
            </p>
          )}
          <button
            disabled={
              documents.length === 0 || isUploading || submit.isPending || latest?.status === "PENDING" || !phoneNumber
            }
            onClick={() => submit.mutate(documents)}
            className="mt-6 bg-[var(--color-primary)] px-5 py-3 text-sm text-white disabled:opacity-50"
          >
            {submit.isPending ? "Submitting…" : "Submit for review"}
          </button>
        </section>
      </div>
    </div>
  );
}
