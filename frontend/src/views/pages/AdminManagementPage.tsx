import { ADMIN_PERMISSIONS, type AdminAccountDto, type AdminPermission } from "@rental/contracts";
import { useState } from "react";

import { useAdminManagementController } from "../../controllers/admin/use-admin-management-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

export function AdminManagementPage() {
  const controller = useAdminManagementController();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [inviteReason, setInviteReason] = useState("");
  const [changeReason, setChangeReason] = useState("");

  if (controller.admins.isPending) return <LoadingIndicator label="Loading Admin accounts…" />;
  if (controller.admins.isError) {
    return (
      <div className="p-6 lg:p-10">
        <AsyncError
          title="Admin accounts unavailable"
          message="Admin accounts could not be loaded."
          onRetry={() => void controller.admins.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Super Admin only</p>
        <h1 className="mt-3 font-serif text-5xl">Admin management</h1>
        <p className="mt-3 max-w-3xl text-[var(--color-text-subtle)]">
          Invite Admins with no default permissions, then grant only the capabilities required for their assignment.
          Every change is written to the audit log.
        </p>

        {(controller.actionError || controller.successMessage) && (
          <p
            className={`mt-5 border p-3 text-sm ${controller.actionError ? "border-[var(--color-error)] text-[var(--color-error)]" : "border-[var(--color-success)] text-[var(--color-success)]"}`}
            role="status"
          >
            {controller.actionError ?? controller.successMessage}
          </p>
        )}

        <form
          className="mt-8 grid gap-4 border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            controller.clearFeedback();
            controller.invite({ email, displayName, reason: inviteReason }, () => {
              setEmail("");
              setDisplayName("");
              setInviteReason("");
            });
          }}
        >
          <h2 className="font-serif text-2xl md:col-span-2">Invite an Admin</h2>
          <Field label="Name" value={displayName} onChange={setDisplayName} minLength={2} />
          <Field label="Email" value={email} onChange={setEmail} type="email" />
          <label className="text-sm md:col-span-2">
            Operational reason
            <textarea
              required
              minLength={3}
              maxLength={500}
              value={inviteReason}
              onChange={(event) => setInviteReason(event.target.value)}
              className="mt-2 min-h-24 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
            />
          </label>
          <button
            type="submit"
            disabled={controller.invitation.isPending}
            className="bg-[var(--color-primary)] px-5 py-3 text-white disabled:opacity-50 md:w-fit"
          >
            {controller.invitation.isPending ? "Sending invitation…" : "Send one-time invitation"}
          </button>
        </form>

        <section className="mt-8" aria-labelledby="admin-list-title">
          <h2 id="admin-list-title" className="font-serif text-3xl">
            Admin accounts
          </h2>
          <label className="mt-4 block max-w-xl text-sm">
            Reason for the next permission or deactivation change
            <input
              required
              minLength={3}
              maxLength={500}
              value={changeReason}
              onChange={(event) => setChangeReason(event.target.value)}
              className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
            />
          </label>
          <div className="mt-5 grid gap-5">
            {controller.admins.data?.admins.length ? (
              controller.admins.data.admins.map((admin) => (
                <AdminCard
                  key={admin.id}
                  admin={admin}
                  reason={changeReason}
                  busy={controller.permission.isPending || controller.deactivation.isPending}
                  onPermission={(permission, action) =>
                    controller.setPermission({ adminId: admin.id, permission, action, reason: changeReason })
                  }
                  onDeactivate={() => controller.deactivate(admin.id, changeReason)}
                />
              ))
            ) : (
              <p className="border border-[var(--color-border)] p-5 text-[var(--color-text-subtle)]">
                No Admin accounts exist.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function AdminCard({
  admin,
  reason,
  busy,
  onPermission,
  onDeactivate,
}: {
  admin: AdminAccountDto;
  reason: string;
  busy: boolean;
  onPermission: (permission: AdminPermission, action: "grant" | "revoke") => void;
  onDeactivate: () => void;
}) {
  return (
    <article className="border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-2xl">{admin.name}</h3>
          <p className="break-all text-sm text-[var(--color-text-subtle)]">{admin.email}</p>
        </div>
        <span className="border border-[var(--color-border)] px-3 py-1 text-xs uppercase tracking-wider">
          {admin.invitationPending ? "Invitation pending" : admin.status}
        </span>
      </div>
      <fieldset className="mt-5" disabled={busy || admin.status !== "ACTIVE" || reason.trim().length < 3}>
        <legend className="text-sm font-medium">Granted permissions</legend>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {ADMIN_PERMISSIONS.map((permission) => {
            const granted = admin.permissions.includes(permission);
            return (
              <label
                key={permission}
                className="flex items-center gap-2 border border-[var(--color-border)] p-3 text-sm"
              >
                <input
                  type="checkbox"
                  checked={granted}
                  onChange={() => onPermission(permission, granted ? "revoke" : "grant")}
                />
                {permission.replaceAll("_", " ")}
              </label>
            );
          })}
        </div>
      </fieldset>
      {admin.status === "ACTIVE" && (
        <button
          type="button"
          disabled={busy || reason.trim().length < 3}
          onClick={() => {
            if (window.confirm(`Deactivate ${admin.name}? Their sessions and permissions will be revoked.`)) {
              onDeactivate();
            }
          }}
          className="mt-5 border border-[var(--color-error)] px-4 py-2 text-sm text-[var(--color-error)] disabled:opacity-50"
        >
          Deactivate Admin
        </button>
      )}
    </article>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  minLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  minLength?: number;
}) {
  return (
    <label className="text-sm">
      {label}
      <input
        required
        type={type}
        minLength={minLength}
        maxLength={type === "email" ? 320 : 120}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
      />
    </label>
  );
}
