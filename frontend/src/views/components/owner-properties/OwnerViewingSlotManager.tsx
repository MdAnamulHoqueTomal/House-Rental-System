import { PLATFORM_POLICY, type ViewingSlotInputDto } from "@rental/contracts";
import { CalendarClock, Pencil, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import type { OwnerPropertyViewModel } from "../../../controllers/properties/use-owner-properties-controller";

interface OwnerViewingSlotManagerProps {
  property: OwnerPropertyViewModel;
  isPending: boolean;
  onCreate: (slot: ViewingSlotInputDto) => void;
  onUpdate: (slotId: string, slot: ViewingSlotInputDto) => void;
  onClose: (slotId: string) => void;
}

interface SlotDraft {
  slotId: string | null;
  startAt: string;
  endAt: string;
  capacity: string;
}

const emptyDraft: SlotDraft = { slotId: null, startAt: "", endAt: "", capacity: "3" };

export function OwnerViewingSlotManager({
  property,
  isPending,
  onCreate,
  onUpdate,
  onClose,
}: OwnerViewingSlotManagerProps) {
  const [draft, setDraft] = useState<SlotDraft | null>(null);
  const [closingSlotId, setClosingSlotId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [renderedAt] = useState(() => Date.now());
  const minimum = localDateTime(renderedAt, PLATFORM_POLICY.viewingSlots.minimumLeadHours);
  const maximum = localDateTime(renderedAt, PLATFORM_POLICY.viewingSlots.schedulingHorizonDays * 24);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || !draft.startAt || !draft.endAt || !draft.capacity) {
      setValidationError("Complete every viewing-slot field.");
      return;
    }
    const startAt = new Date(draft.startAt);
    const endAt = new Date(draft.endAt);
    if (Number.isNaN(startAt.valueOf()) || Number.isNaN(endAt.valueOf()) || endAt <= startAt) {
      setValidationError("Enter a valid end time after the start time.");
      return;
    }
    const slot: ViewingSlotInputDto = {
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      capacity: Number(draft.capacity),
    };
    if (draft.slotId) onUpdate(draft.slotId, slot);
    else onCreate(slot);
    setValidationError(null);
    setDraft(null);
  }

  return (
    <section
      className="mt-4 border-t border-[var(--color-border)] pt-4"
      aria-label={`Viewing slots for ${property.title}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]">
          <CalendarClock size={15} aria-hidden="true" /> Viewing slots
        </p>
        <button
          type="button"
          onClick={() => {
            setDraft(emptyDraft);
            setValidationError(null);
          }}
          disabled={
            isPending ||
            property.viewingSlots.filter(
              (slot) => slot.status === "OPEN" && new Date(slot.startAt).valueOf() > renderedAt,
            ).length >= PLATFORM_POLICY.viewingSlots.maximumPerListing
          }
          className="flex items-center gap-1 text-xs underline disabled:opacity-50"
        >
          <Plus size={13} aria-hidden="true" /> Add time
        </button>
      </div>
      {property.viewingSlots.length > 0 ? (
        <ul className="mt-3 space-y-3 text-xs text-[var(--color-text-subtle)]">
          {property.viewingSlots.map((slot) => {
            const editable =
              slot.status === "OPEN" &&
              slot.reservedCount === 0 &&
              new Date(slot.startAt).valueOf() > renderedAt + PLATFORM_POLICY.viewingSlots.editCutoffHours * 3_600_000;
            const closable = slot.status === "OPEN" && new Date(slot.startAt).valueOf() > renderedAt;
            return (
              <li key={slot.id} className="border border-[var(--color-border)] p-3">
                <span className="block text-[var(--color-text)]">
                  {formatSlotTime(slot.startAt, slot.timezone)} – {formatSlotTime(slot.endAt, slot.timezone, true)}
                </span>
                <span>
                  {slot.reservedCount}/{slot.capacity} selected · {slot.status.toLowerCase()}
                </span>
                {closingSlotId === slot.id ? (
                  <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Confirm closing viewing slot">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        onClose(slot.id);
                        setClosingSlotId(null);
                      }}
                      className="border border-[var(--color-error)] px-2 py-1 text-[var(--color-error)]"
                    >
                      Confirm close
                    </button>
                    <button type="button" onClick={() => setClosingSlotId(null)} className="px-2 py-1 underline">
                      Keep open
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex gap-3">
                    {editable ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          setDraft({
                            slotId: slot.id,
                            startAt: toLocalInput(slot.startAt),
                            endAt: toLocalInput(slot.endAt),
                            capacity: String(slot.capacity),
                          })
                        }
                        className="flex items-center gap-1 underline disabled:opacity-50"
                      >
                        <Pencil size={12} aria-hidden="true" /> Edit
                      </button>
                    ) : null}
                    {closable ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setClosingSlotId(slot.id)}
                        className="flex items-center gap-1 underline disabled:opacity-50"
                      >
                        <X size={12} aria-hidden="true" /> Close
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-[var(--color-text-subtle)]">No viewing times are published yet.</p>
      )}
      {draft ? (
        <form onSubmit={submit} className="mt-3 space-y-2 border border-[var(--color-border)] p-3">
          <SlotInput
            label="Start"
            type="datetime-local"
            min={minimum}
            max={maximum}
            value={draft.startAt}
            onChange={(value) => setDraft({ ...draft, startAt: value })}
          />
          <SlotInput
            label="End"
            type="datetime-local"
            min={draft.startAt || minimum}
            max={maximum}
            value={draft.endAt}
            onChange={(value) => setDraft({ ...draft, endAt: value })}
          />
          <SlotInput
            label="Client capacity"
            type="number"
            min={String(PLATFORM_POLICY.viewingSlots.minimumCapacity)}
            max={String(PLATFORM_POLICY.viewingSlots.maximumCapacity)}
            value={draft.capacity}
            onChange={(value) => setDraft({ ...draft, capacity: value })}
          />
          {validationError ? (
            <p className="text-xs text-[var(--color-error)]" role="alert">
              {validationError}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isPending}
              className="bg-[var(--color-primary)] px-3 py-2 text-xs text-white disabled:opacity-50"
            >
              {isPending ? "Saving…" : draft.slotId ? "Save time" : "Add time"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="px-3 py-2 text-xs underline">
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function SlotInput({
  label,
  type,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  type: "datetime-local" | "number";
  min: string;
  max: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-xs">
      {label}
      <input
        required
        type={type}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-bg)] p-2"
      />
    </label>
  );
}

function localDateTime(referenceTime: number, offsetHours: number) {
  return toLocalInput(new Date(referenceTime + offsetHours * 3_600_000).toISOString());
}

function toLocalInput(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function formatSlotTime(value: string, timezone: string, timeOnly = false) {
  return new Intl.DateTimeFormat(undefined, {
    ...(timeOnly ? {} : { dateStyle: "medium" as const }),
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}
