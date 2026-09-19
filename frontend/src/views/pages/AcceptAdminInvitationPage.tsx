import { Link, useSearchParams } from "react-router-dom";

import { useAcceptAdminInvitationController } from "../../controllers/admin/use-accept-admin-invitation-controller";

export function AcceptAdminInvitationPage() {
  const [params] = useSearchParams();
  const controller = useAcceptAdminInvitationController(params.get("token") ?? "");

  return (
    <main className="min-h-screen bg-[var(--color-bg)] p-5 py-16">
      <form
        className="mx-auto max-w-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-7"
        onSubmit={(event) => {
          event.preventDefault();
          controller.submit();
        }}
      >
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Secure Admin setup</p>
        <h1 className="mt-3 font-serif text-4xl">Accept Admin invitation</h1>
        <p className="mt-3 text-sm text-[var(--color-text-subtle)]">
          Create your private password. Your Super Admin will grant permissions separately after activation.
        </p>
        <label className="mt-6 block text-sm">
          Password
          <input
            type="password"
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            value={controller.password}
            onChange={(event) => controller.setPassword(event.target.value)}
            className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
          />
        </label>
        <label className="mt-4 block text-sm">
          Confirm password
          <input
            type="password"
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            value={controller.confirmation}
            onChange={(event) => controller.setConfirmation(event.target.value)}
            className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
          />
        </label>
        {(controller.validationError || controller.error) && (
          <p className="mt-4 text-sm text-[var(--color-error)]" role="alert">
            {controller.validationError ?? controller.error}
          </p>
        )}
        {controller.acceptance.isSuccess ? (
          <p className="mt-5 text-sm text-[var(--color-success)]" role="status">
            Account activated.{" "}
            <Link to="/login" className="underline">
              Sign in now
            </Link>
            .
          </p>
        ) : (
          <button
            type="submit"
            disabled={!controller.canSubmit}
            className="mt-5 w-full bg-[var(--color-primary)] px-5 py-3 text-white disabled:opacity-50"
          >
            {controller.acceptance.isPending ? "Activating…" : "Activate Admin account"}
          </button>
        )}
      </form>
    </main>
  );
}
