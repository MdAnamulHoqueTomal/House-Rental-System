import type { AgentProfileDto, AgentStatus, CreateAgentProfileDto } from "@rental/contracts";
import { useState } from "react";

import {
  agentDirectoryErrorMessage,
  useAgentManagementController,
} from "../../controllers/agents/use-agent-management-controller";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const EMPTY_FORM: CreateAgentProfileDto = { displayName: "", email: "", phone: "", whatsappPhone: "", reason: "" };

export function AgentManagementPage() {
  const controller = useAgentManagementController();
  const [form, setForm] = useState(EMPTY_FORM);

  if (controller.agents.isPending) return <LoadingIndicator label="Loading Agent directory…" />;
  if (controller.agents.isError) {
    return (
      <div className="p-6 lg:p-10">
        <AsyncError
          title="Agent directory unavailable"
          message={agentDirectoryErrorMessage(controller.agents.error)}
          onRetry={() => void controller.agents.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Staff directory</p>
        <h1 className="mt-3 font-serif text-5xl">Agent management</h1>
        <p className="mt-3 max-w-3xl text-[var(--color-text-subtle)]">
          Create non-login field profiles and control assignment eligibility. Private contact details appear only in
          this permission-scoped workspace.
        </p>

        {controller.feedback ? (
          <p
            role="status"
            className={`mt-5 border p-3 text-sm ${controller.feedback.kind === "error" ? "border-[var(--color-error)] text-[var(--color-error)]" : "border-[var(--color-success)] text-[var(--color-success)]"}`}
          >
            {controller.feedback.message}
          </p>
        ) : null}

        <form
          className="mt-8 grid gap-4 border border-[var(--color-border)] bg-[var(--color-surface)] p-6 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            controller.clearFeedback();
            controller.creation.mutate(form, { onSuccess: () => setForm(EMPTY_FORM) });
          }}
        >
          <h2 className="font-serif text-2xl md:col-span-2">Add field Agent</h2>
          <Field
            label="Full name"
            value={form.displayName}
            onChange={(displayName) => setForm({ ...form, displayName })}
          />
          <Field label="Email" type="email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
          <Field
            label="Phone"
            value={form.phone}
            onChange={(phone) => setForm({ ...form, phone })}
            placeholder="01712345678 or +8801712345678"
          />
          <Field
            label="WhatsApp"
            value={form.whatsappPhone}
            onChange={(whatsappPhone) => setForm({ ...form, whatsappPhone })}
            placeholder="01812345678 or +8801812345678"
          />
          <Field
            label="Operational reason"
            value={form.reason}
            onChange={(reason) => setForm({ ...form, reason })}
            wide
          />
          <button
            type="submit"
            disabled={controller.creation.isPending}
            className="bg-[var(--color-primary)] px-5 py-3 text-white disabled:opacity-50 md:w-fit"
          >
            {controller.creation.isPending ? "Creating Agent…" : "Create Agent"}
          </button>
        </form>

        <section className="mt-10" aria-labelledby="agent-directory-title">
          <h2 id="agent-directory-title" className="font-serif text-3xl">
            Agent directory
          </h2>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {controller.agents.data?.agents.length ? (
              controller.agents.data.agents.map((agent) => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  busy={controller.update.isPending}
                  onUpdate={controller.update.mutate}
                />
              ))
            ) : (
              <p className="border border-[var(--color-border)] p-5 text-[var(--color-text-subtle)]">
                No Agent profiles exist.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function AgentCard({
  agent,
  busy,
  onUpdate,
}: {
  agent: AgentProfileDto;
  busy: boolean;
  onUpdate: ReturnType<typeof useAgentManagementController>["update"]["mutate"];
}) {
  const [displayName, setDisplayName] = useState(agent.displayName);
  const [email, setEmail] = useState(agent.email ?? "");
  const [phone, setPhone] = useState(agent.phone ?? "");
  const [whatsappPhone, setWhatsappPhone] = useState(agent.whatsappPhone ?? "");
  const [status, setStatus] = useState<AgentStatus>(agent.status);
  const [available, setAvailable] = useState(agent.available);
  const [reason, setReason] = useState("");
  return (
    <article className="border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-2xl">{agent.displayName}</h3>
          <p className="text-sm text-[var(--color-text-subtle)]">{agent.employeeCode}</p>
        </div>
        <span className="border border-[var(--color-border)] px-2 py-1 text-xs uppercase">
          {agent.complete ? "Complete" : "Needs details"}
        </span>
      </div>
      <dl className="mt-4 grid gap-2 text-sm">
        <div>
          <dt className="text-[var(--color-text-subtle)]">Email</dt>
          <dd className="break-all">{agent.email ?? "Missing"}</dd>
        </div>
        <div>
          <dt className="text-[var(--color-text-subtle)]">Phone / WhatsApp</dt>
          <dd>
            {agent.phone ?? "Missing"} / {agent.whatsappPhone ?? "Missing"}
          </dd>
        </div>
      </dl>
      <form
        className="mt-5 grid gap-3 border-t border-[var(--color-border)] pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          onUpdate({
            agentId: agent.id,
            displayName,
            email,
            phone,
            whatsappPhone,
            status,
            available: status === "ACTIVE" && available,
            expectedRevision: agent.revision,
            reason,
          });
        }}
      >
        <Field label="Full name" value={displayName} onChange={setDisplayName} />
        <Field label="Email" type="email" value={email} onChange={setEmail} />
        <Field label="Phone" value={phone} onChange={setPhone} placeholder="01712345678 or +8801712345678" />
        <Field
          label="WhatsApp"
          value={whatsappPhone}
          onChange={setWhatsappPhone}
          placeholder="01812345678 or +8801812345678"
        />
        <label className="text-sm">
          Status
          <select
            value={status}
            onChange={(event) => {
              const next = event.target.value as AgentStatus;
              setStatus(next);
              if (next !== "ACTIVE") setAvailable(false);
            }}
            className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-2"
          >
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={available}
            disabled={status !== "ACTIVE"}
            onChange={(event) => setAvailable(event.target.checked)}
          />{" "}
          Available for assignment
        </label>
        <Field label="Reason for change" value={reason} onChange={setReason} />
        <button
          type="submit"
          disabled={busy || reason.trim().length < 3}
          className="border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-50"
        >
          Save Agent profile
        </button>
      </form>
    </article>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  wide?: boolean;
}) {
  return (
    <label className={`text-sm ${wide ? "md:col-span-2" : ""}`}>
      {label}
      <input
        required
        type={type}
        minLength={3}
        maxLength={type === "email" ? 320 : 500}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-3"
      />
    </label>
  );
}
