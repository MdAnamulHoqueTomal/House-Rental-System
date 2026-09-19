import { PLATFORM_POLICY } from "@rental/contracts";
import { CalendarClock, Plus, Trash2 } from "lucide-react";

import type { ViewingSlotFormState } from "../../../controllers/properties/use-owner-properties-controller";

interface ViewingSlotEditorProps {
  slots: ViewingSlotFormState[];
  error?: string;
  onChange: (slots: ViewingSlotFormState[]) => void;
}

export function ViewingSlotEditor({ slots, error, onChange }: ViewingSlotEditorProps) {
  const minimum = localDateTime(PLATFORM_POLICY.viewingSlots.minimumLeadHours);
  const maximum = localDateTime(PLATFORM_POLICY.viewingSlots.schedulingHorizonDays * 24);

  function update(index: number, field: keyof ViewingSlotFormState, value: string) {
    onChange(slots.map((slot, slotIndex) => (slotIndex === index ? { ...slot, [field]: value } : slot)));
  }

  return (
    <fieldset className="space-y-4 border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
      <legend className="px-2 text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
        Viewing availability
      </legend>
      <p className="text-sm normal-case tracking-normal text-[var(--color-text-subtle)]">
        Add times Clients may request. Each slot can accept up to {PLATFORM_POLICY.viewingSlots.maximumCapacity}{" "}
        Clients.
      </p>
      {slots.map((slot, index) => (
        <div key={index} className="space-y-3 border-t border-[var(--color-border)] pt-4 first:border-0 first:pt-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm normal-case tracking-normal">
              <CalendarClock size={16} aria-hidden="true" /> Slot {index + 1}
            </span>
            <button
              type="button"
              disabled={slots.length === PLATFORM_POLICY.viewingSlots.minimumPerListing}
              onClick={() => onChange(slots.filter((_, slotIndex) => slotIndex !== index))}
              className="inline-flex items-center gap-1 text-xs normal-case tracking-normal disabled:opacity-40"
              aria-label={`Remove viewing slot ${index + 1}`}
            >
              <Trash2 size={14} aria-hidden="true" /> Remove
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs normal-case tracking-normal">
              Starts
              <input
                required
                type="datetime-local"
                min={minimum}
                max={maximum}
                value={slot.startAt}
                onChange={(event) => update(index, "startAt", event.target.value)}
                className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
              />
            </label>
            <label className="text-xs normal-case tracking-normal">
              Ends
              <input
                required
                type="datetime-local"
                min={slot.startAt || minimum}
                max={maximum}
                value={slot.endAt}
                onChange={(event) => update(index, "endAt", event.target.value)}
                className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
              />
            </label>
          </div>
          <label className="block text-xs normal-case tracking-normal">
            Client capacity
            <input
              required
              type="number"
              min={PLATFORM_POLICY.viewingSlots.minimumCapacity}
              max={PLATFORM_POLICY.viewingSlots.maximumCapacity}
              value={slot.capacity}
              onChange={(event) => update(index, "capacity", event.target.value)}
              className="mt-1 w-full border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
            />
          </label>
        </div>
      ))}
      <button
        type="button"
        disabled={slots.length >= PLATFORM_POLICY.viewingSlots.maximumPerListing}
        onClick={() => onChange([...slots, { startAt: "", endAt: "", capacity: "3" }])}
        className="inline-flex items-center gap-2 border border-[var(--color-border)] px-3 py-2 text-xs normal-case tracking-normal disabled:opacity-40"
      >
        <Plus size={14} aria-hidden="true" /> Add another slot
      </button>
      {error ? (
        <p className="text-sm normal-case tracking-normal text-[var(--color-error)]" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function localDateTime(offsetHours: number) {
  const date = new Date(Date.now() + offsetHours * 3_600_000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
