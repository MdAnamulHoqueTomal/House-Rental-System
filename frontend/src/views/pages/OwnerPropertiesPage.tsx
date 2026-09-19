import { Archive, ArrowRight, ImageUp, Pencil, Plus, RotateCcw, Send, X } from "lucide-react";
import { cloneElement, useId, useState, type ReactElement } from "react";

import {
  useOwnerPropertiesController,
  type OwnerPropertyViewModel,
} from "../../controllers/properties/use-owner-properties-controller";
import { formatRent } from "../../shared/rent-formatter";
import { PropertyLifecycleDialog } from "../components/owner-properties/PropertyLifecycleDialog";
import { OwnerViewingSlotManager } from "../components/owner-properties/OwnerViewingSlotManager";
import { ViewingSlotEditor } from "../components/owner-properties/ViewingSlotEditor";
import { AddressMapPicker } from "../components/properties/AddressMapPicker";
import { AsyncError, LoadingIndicator } from "../components/shared/AsyncFeedback";

const editableStatuses = new Set<OwnerPropertyViewModel["status"]>(["DRAFT"]);

const statusGuidance: Record<OwnerPropertyViewModel["status"], string> = {
  DRAFT: "Draft listings can be edited and submitted when they are ready for review.",
  PENDING_REVIEW: "This listing is under review. Editing is locked until a reviewer returns it for changes.",
  ACTIVE: "This approved listing is live. Editing is locked to preserve the reviewed public record.",
  FLAGGED:
    "This listing was flagged for a safety review and is hidden from the public. Editing is locked until the platform Super Admin resolves the flag.",
  ARCHIVED: "This listing is not public. Restore it as a private draft to edit and submit it for review again.",
  DEAL_CONFIRMED: "This listing is locked because a rental deal has already been confirmed.",
};

/** Owner portfolio with Figma-system forms, direct upload state, and lifecycle actions. */
export function OwnerPropertiesPage() {
  const [availabilityInputs, setAvailabilityInputs] = useState<Record<string, string>>({});
  const {
    form,
    setForm,
    locationConfirmed,
    updateLocation,
    confirmLocation,
    media,
    viewingSlots = [{ startAt: "", endAt: "", capacity: "3" }],
    setViewingSlots = () => undefined,
    uploadError,
    formError,
    fieldErrors,
    editingPropertyId,
    isUploading,
    uploadProgress,
    portfolio,
    save,
    submit,
    addViewingSlot = { isPending: false, mutate: () => undefined },
    editViewingSlot = { isPending: false, mutate: () => undefined },
    closePropertyViewingSlot = { isPending: false, mutate: () => undefined },
    scheduleAvailability = { isPending: false, mutate: () => undefined },
    relist = { isPending: false, mutate: () => undefined },
    archive,
    restore,
    lifecycleCandidate,
    lifecycleError,
    isLifecyclePending,
    propertyActionFeedback,
    uploadFile,
    cancelUpload,
    removeMedia,
    startEditing,
    cancelEditing,
    requestArchive,
    requestRestore,
    cancelLifecycleAction,
    confirmLifecycleAction,
    saveDraft,
  } = useOwnerPropertiesController();
  return (
    <div className="min-h-full bg-[var(--color-bg)] p-5 lg:p-10">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-accent)]">Owner portfolio</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-6 border-b border-[var(--color-border)] pb-7">
          <div>
            <h1 className="font-serif text-5xl">Your residences</h1>
            <p className="mt-3 max-w-xl text-[var(--color-text-subtle)]">
              Create a considered listing, add verified images, then submit it for platform review.
            </p>
          </div>
          <span className="border border-[var(--color-border)] px-4 py-2 text-sm">
            {portfolio.data?.properties.length ?? 0} listings
          </span>
        </div>
        <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section>
            {portfolio.isLoading ? <LoadingIndicator label="Loading your portfolio…" /> : null}
            {portfolio.isError && (
              <AsyncError
                title="Your portfolio could not be loaded."
                message="Check your connection and try again."
                onRetry={() => void portfolio.refetch()}
              />
            )}
            {portfolio.isSuccess && portfolio.data.properties.length === 0 ? (
              <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
                <h2 className="font-serif text-3xl">No listings yet.</h2>
                <p className="mt-2 text-sm text-[var(--color-text-subtle)]">
                  Use the listing form to create and save your first draft.
                </p>
              </div>
            ) : null}
            <div className="grid gap-5 md:grid-cols-2">
              {portfolio.data?.properties.map((property) => {
                const canEdit = editableStatuses.has(property.status);
                const isSubmitting = submit.isPending && submit.variables?.id === property.id;
                const isArchiving =
                  archive.isPending &&
                  lifecycleCandidate?.action === "ARCHIVE" &&
                  lifecycleCandidate.property.id === property.id;
                const isRestoring =
                  restore.isPending &&
                  lifecycleCandidate?.action === "RESTORE" &&
                  lifecycleCandidate.property.id === property.id;
                const feedback = propertyActionFeedback?.propertyId === property.id ? propertyActionFeedback : null;

                return (
                  <article
                    key={property.id}
                    className="min-w-0 overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)]"
                  >
                    <div className="aspect-[16/9] bg-[var(--color-surface-alt)]">
                      {property.media[0] && (
                        <img
                          src={property.media[0].secureUrl}
                          alt={`${property.title} cover`}
                          loading="lazy"
                          decoding="async"
                          width={property.media[0].width}
                          height={property.media[0].height}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="p-6">
                      <div className="flex justify-between gap-4">
                        <div>
                          <p className="text-xs uppercase tracking-[0.14em] text-[var(--color-accent)]">
                            {property.status.replaceAll("_", " ")}
                          </p>
                          <h2 className="mt-2 break-words font-serif text-3xl [overflow-wrap:anywhere]">
                            {property.title}
                          </h2>
                        </div>
                        <strong className="shrink-0 text-sm">{formatRent(property.rentAmountMinor)}</strong>
                      </div>
                      {property.status === "DRAFT" || property.status === "ACTIVE" ? (
                        <OwnerViewingSlotManager
                          property={property}
                          isPending={
                            addViewingSlot.isPending || editViewingSlot.isPending || closePropertyViewingSlot.isPending
                          }
                          onCreate={(slot) => addViewingSlot.mutate({ property, slot })}
                          onUpdate={(slotId, slot) => editViewingSlot.mutate({ property, slotId, slot })}
                          onClose={(slotId) => closePropertyViewingSlot.mutate({ property, slotId })}
                        />
                      ) : null}
                      {property.reviewReason && (
                        <p className="mt-4 border-l-2 border-[var(--color-accent)] pl-3 text-sm text-[var(--color-text-subtle)]">
                          {property.reviewReason}
                        </p>
                      )}
                      <p className="mt-4 text-sm leading-6 text-[var(--color-text-subtle)]">
                        {statusGuidance[property.status]}
                      </p>
                      {property.availability === "RESERVED" ? (
                        <p className="mt-4 border-l-2 border-[var(--color-accent)] pl-3 text-sm" role="status">
                          Reserved by an active Deal. Further visit requests and listing lifecycle actions are blocked.
                        </p>
                      ) : null}
                      {property.availability === "SCHEDULED" ? (
                        <p className="mt-4 border-l-2 border-[var(--color-accent)] pl-3 text-sm" role="status">
                          Reavailability is scheduled for{" "}
                          {property.availableFrom
                            ? new Date(property.availableFrom).toLocaleString()
                            : "the selected time"}
                          . You must explicitly republish it after that time.
                        </p>
                      ) : null}
                      {property.availability === "READY_TO_RELIST" ? (
                        <p className="mt-4 border-l-2 border-[var(--color-success)] pl-3 text-sm" role="status">
                          This listing is ready for your explicit republish request.
                        </p>
                      ) : null}
                      {feedback ? (
                        <p
                          className={`mt-4 border p-3 text-sm ${
                            feedback.tone === "success"
                              ? "border-[var(--color-success)] text-[var(--color-success)]"
                              : "border-[var(--color-error)] bg-[var(--color-error-bg)] text-[var(--color-error)]"
                          }`}
                          role={feedback.tone === "error" ? "alert" : "status"}
                        >
                          {feedback.message}
                        </p>
                      ) : null}
                      <div className="mt-6 flex flex-wrap gap-3">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => startEditing(property)}
                            disabled={isSubmitting || isLifecyclePending}
                            className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm"
                            aria-label={`Edit ${property.title}`}
                          >
                            <Pencil size={15} aria-hidden="true" />
                            Edit
                          </button>
                        )}
                        {canEdit && editingPropertyId !== property.id && (
                          <button
                            type="button"
                            onClick={() => submit.mutate(property)}
                            disabled={submit.isPending || isLifecyclePending}
                            className="flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-60"
                            aria-label={`Submit ${property.title} for review`}
                          >
                            <Send size={15} aria-hidden="true" />
                            {isSubmitting ? "Submitting…" : "Submit"}
                          </button>
                        )}
                        {property.status !== "ARCHIVED" &&
                          property.status !== "DEAL_CONFIRMED" &&
                          property.availability !== "RESERVED" &&
                          editingPropertyId !== property.id && (
                            <button
                              type="button"
                              onClick={() => requestArchive(property)}
                              disabled={submit.isPending || isLifecyclePending}
                              className="flex items-center gap-2 border border-[var(--color-primary)] px-4 py-2 text-sm disabled:opacity-60"
                              aria-label={`Archive ${property.title}`}
                            >
                              <Archive size={15} aria-hidden="true" />
                              {isArchiving ? "Archiving…" : "Archive"}
                            </button>
                          )}
                        {property.status === "ARCHIVED" ? (
                          <button
                            type="button"
                            onClick={() => requestRestore(property)}
                            disabled={submit.isPending || isLifecyclePending}
                            className="flex items-center gap-2 bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-60"
                            aria-label={`Restore ${property.title} as draft`}
                          >
                            <RotateCcw size={15} aria-hidden="true" />
                            {isRestoring ? "Restoring…" : "Restore as draft"}
                          </button>
                        ) : null}
                        {property.status === "ACTIVE" && property.availability === "UNAVAILABLE" ? (
                          <label className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="sr-only">Schedule reavailability for {property.title}</span>
                            <input
                              type="datetime-local"
                              value={availabilityInputs[property.id] ?? ""}
                              onChange={(event) =>
                                setAvailabilityInputs((current) => ({ ...current, [property.id]: event.target.value }))
                              }
                            />
                            <button
                              type="button"
                              disabled={!availabilityInputs[property.id] || scheduleAvailability.isPending}
                              onClick={() =>
                                scheduleAvailability.mutate({
                                  property,
                                  availableFrom: availabilityInputs[property.id]!,
                                })
                              }
                              className="border border-[var(--color-primary)] px-4 py-2 disabled:opacity-60"
                            >
                              {scheduleAvailability.isPending ? "Scheduling…" : "Schedule reavailability"}
                            </button>
                          </label>
                        ) : null}
                        {property.status === "ACTIVE" && property.availability === "READY_TO_RELIST" ? (
                          <button
                            type="button"
                            disabled={relist.isPending}
                            onClick={() => relist.mutate(property)}
                            className="bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-60"
                          >
                            {relist.isPending ? "Republishing…" : "Republish listing"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          <aside
            id="property-editor"
            className="h-fit border border-[var(--color-border)] bg-[var(--color-surface)] p-6 xl:sticky xl:top-8"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {editingPropertyId ? <Pencil size={20} aria-hidden="true" /> : <Plus size={20} aria-hidden="true" />}
                <h2 className="font-serif text-3xl">{editingPropertyId ? "Edit listing" : "Create a listing"}</h2>
              </div>
              {editingPropertyId ? (
                <button type="button" onClick={cancelEditing} className="text-sm underline">
                  Cancel
                </button>
              ) : null}
            </div>
            <form onSubmit={saveDraft} className="mt-6 space-y-4">
              <Field label="Property title" error={fieldErrors.title}>
                <input
                  required
                  minLength={5}
                  maxLength={160}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </Field>
              <Field label="Description" error={fieldErrors.description}>
                <textarea
                  required
                  minLength={20}
                  maxLength={5000}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Monthly rent (BDT)" error={fieldErrors.rent}>
                  <input
                    required
                    type="number"
                    min="0"
                    value={form.rent}
                    onChange={(e) => setForm({ ...form, rent: e.target.value })}
                  />
                </Field>
                <Field label="Property type" error={fieldErrors.type}>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as typeof form.type })}
                  >
                    <option>APARTMENT</option>
                    <option>HOUSE</option>
                    <option>CONDO</option>
                    <option>TOWNHOUSE</option>
                    <option>STUDIO</option>
                    <option>ROOM</option>
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Bedrooms" error={fieldErrors.bedrooms}>
                  <input
                    required
                    type="number"
                    min="0"
                    max="100"
                    value={form.bedrooms}
                    onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
                  />
                </Field>
                <Field label="Bathrooms" error={fieldErrors.bathrooms}>
                  <input
                    required
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={form.bathrooms}
                    onChange={(e) => setForm({ ...form, bathrooms: e.target.value })}
                  />
                </Field>
              </div>
              <AddressMapPicker
                address={form.address}
                latitude={form.latitude}
                longitude={form.longitude}
                isConfirmed={locationConfirmed}
                onChange={updateLocation}
                onConfirm={confirmLocation}
                error={fieldErrors.location || fieldErrors.address || fieldErrors.latitude || fieldErrors.longitude}
              />
              {!editingPropertyId ? (
                <ViewingSlotEditor
                  slots={viewingSlots}
                  {...(fieldErrors.viewingSlots ? { error: fieldErrors.viewingSlots } : {})}
                  onChange={setViewingSlots}
                />
              ) : null}
              <label className="flex cursor-pointer items-center justify-center gap-2 border border-dashed border-[var(--color-accent)] bg-[var(--color-bg)] px-4 py-5 text-sm">
                <ImageUp size={18} aria-hidden="true" />
                Add verified images
                <input
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={isUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadFile(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              <p className="text-xs text-[var(--color-text-subtle)]" aria-live="polite">
                {isUploading
                  ? `Uploading image… ${uploadProgress}%`
                  : `${media.length} image${media.length === 1 ? "" : "s"} verified · JPEG, PNG, WebP · 10 MB max`}
              </p>
              {isUploading ? (
                <div className="space-y-2">
                  <div
                    className="h-1.5 overflow-hidden bg-[var(--color-border)]"
                    role="progressbar"
                    aria-label="Property image upload progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={uploadProgress}
                  >
                    <div
                      className="h-full bg-[var(--color-accent)] transition-[width] motion-reduce:transition-none"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <button type="button" className="text-xs underline" onClick={cancelUpload}>
                    Cancel upload
                  </button>
                </div>
              ) : null}
              {media.length > 0 ? (
                <div className="grid grid-cols-3 gap-2" aria-label="Verified listing images">
                  {media.map((asset, index) => (
                    <div key={`${asset.publicId}-${asset.version}`} className="relative">
                      <img
                        src={asset.secureUrl}
                        alt={`Verified listing image ${index + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="aspect-square w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeMedia(index)}
                        className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center bg-white/90 text-[var(--color-error)]"
                        aria-label={`Remove verified listing image ${index + 1}`}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              {fieldErrors.media && (
                <p className="text-sm text-[var(--color-error)]" role="alert">
                  {fieldErrors.media}
                </p>
              )}
              {uploadError && (
                <p className="text-sm text-[var(--color-error)]" role="alert">
                  {uploadError}
                </p>
              )}
              {formError && (
                <p className="text-sm text-[var(--color-error)]" role="alert">
                  {formError}
                </p>
              )}
              <button
                disabled={save.isPending || isUploading}
                className="flex w-full justify-center gap-2 bg-[var(--color-primary)] px-4 py-3 text-sm text-white disabled:opacity-60"
              >
                {save.isPending ? "Saving…" : editingPropertyId ? "Save changes" : "Save draft"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          </aside>
        </div>
      </div>
      <PropertyLifecycleDialog
        candidate={lifecycleCandidate}
        isPending={isLifecyclePending}
        error={lifecycleError}
        onCancel={cancelLifecycleAction}
        onConfirm={confirmLifecycleAction}
      />
    </div>
  );
}
function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | undefined;
  children: ReactElement<{
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean | "true" | "false";
  }>;
}) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;

  return (
    <div className="block text-xs uppercase tracking-[0.13em] text-[var(--color-text-subtle)]">
      <label htmlFor={fieldId}>{label}</label>
      <span className="mt-2 block [&_input]:w-full [&_input]:border [&_input]:border-[var(--color-border)] [&_input]:bg-[var(--color-bg)] [&_input]:p-3 [&_select]:w-full [&_select]:border [&_select]:border-[var(--color-border)] [&_select]:bg-[var(--color-bg)] [&_select]:p-3 [&_textarea]:min-h-28 [&_textarea]:w-full [&_textarea]:border [&_textarea]:border-[var(--color-border)] [&_textarea]:bg-[var(--color-bg)] [&_textarea]:p-3">
        {error
          ? cloneElement(children, {
              id: fieldId,
              "aria-describedby": errorId,
              "aria-invalid": true,
            })
          : cloneElement(children, { id: fieldId })}
      </span>
      {error && (
        <span id={errorId} className="mt-2 block normal-case tracking-normal text-[var(--color-error)]" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
