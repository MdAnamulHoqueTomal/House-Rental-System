import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  propertyDraftSchema,
  type PropertyDraftDto,
  type PropertyType,
  type ViewingSlotInputDto,
} from "@rental/contracts";

import {
  archiveProperty,
  closeViewingSlot,
  createProperty,
  createViewingSlot,
  createUploadSignature,
  getMyProperties,
  restoreProperty,
  relistProperty,
  schedulePropertyAvailability,
  submitProperty,
  updateProperty,
  updateViewingSlot,
  verifyUpload,
  type OwnerProperty,
} from "../../models/api/property.api";
import { queryKeys } from "../../models/query-keys";
import { uploadFormData } from "../../models/api/direct-upload";

interface PropertyFormState {
  title: string;
  description: string;
  rent: string;
  address: string;
  bedrooms: string;
  bathrooms: string;
  type: PropertyType;
  longitude: string;
  latitude: string;
}

export interface ViewingSlotFormState {
  startAt: string;
  endAt: string;
  capacity: string;
}

const initialForm: PropertyFormState = {
  title: "",
  description: "",
  rent: "",
  address: "",
  bedrooms: "1",
  bathrooms: "1",
  type: "APARTMENT",
  longitude: "",
  latitude: "",
};

interface ApiErrorEnvelope {
  error?: { code?: string; message?: string; details?: { field?: string; message?: string }[] };
}

type PropertyFormField = keyof typeof initialForm | "location" | "media" | "viewingSlots";
type PropertyFormErrors = Partial<Record<PropertyFormField, string>>;
type PropertyActionFeedback = { propertyId: string; tone: "success" | "error"; message: string };

/** Owner listing shape exposed by the controller for property-management views. */
export type OwnerPropertyViewModel = OwnerProperty;
/** Owner lifecycle action presented by the property-management confirmation dialog. */
export type OwnerPropertyLifecycleAction = "ARCHIVE" | "RESTORE";

/** Converts schema/API field paths to the corresponding owner-listing controls. */
function propertyFormField(path: string): PropertyFormField | null {
  if (path === "rentAmountMinor") return "rent";
  if (path === "location.coordinates.0") return "longitude";
  if (path === "location.coordinates.1") return "latitude";
  if (path === "media" || path.startsWith("media.")) return "media";
  if (path === "viewingSlots" || path.startsWith("viewingSlots.")) return "viewingSlots";
  return path in initialForm ? (path as keyof typeof initialForm) : null;
}

/** Uses the shared API contract for browser preflight validation. */
export function validatePropertyDraft(input: PropertyDraftDto): PropertyFormErrors {
  const result = propertyDraftSchema.safeParse(input);
  if (result.success) return {};

  return result.error.issues.reduce<PropertyFormErrors>((errors, issue) => {
    const field = propertyFormField(issue.path.join("."));
    if (field && !errors[field]) errors[field] = issue.message;
    return errors;
  }, {});
}

/** Preserves authoritative API validation details when a request reaches the server. */
export function getPropertyApiValidationErrors(error: unknown): PropertyFormErrors {
  const details = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.details : undefined;
  if (!Array.isArray(details)) return {};

  return details.reduce<PropertyFormErrors>((errors, detail) => {
    const field = detail.field ? propertyFormField(detail.field) : null;
    if (field && detail.message && !errors[field]) errors[field] = detail.message;
    return errors;
  }, {});
}

/**
 * Converts expected upload authorization failures into instructions an owner can act on.
 *
 * @param error - The error envelope returned by the API client or a browser upload error.
 * @returns A safe, user-facing upload error message.
 */
export function getPropertyUploadErrorMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.code : undefined;

  switch (code) {
    case "VERIFICATION_REQUIRED":
      return "Your house-owner verification must be approved before you can upload property images. Complete it from Verification.";
    case "FORBIDDEN_ORIGIN":
      return "Image uploads are not enabled for this deployed site yet. Ask an administrator to allowlist this site's exact URL.";
    case "UNAUTHORIZED":
    case "INVALID_TOKEN":
      return "Your session has expired. Sign in again, then retry the upload.";
    default:
      return error instanceof Error ? error.message : "Upload failed. Please retry with a different image.";
  }
}

/** Returns the safe API-presenter message for a listing action, with a network-error fallback. */
export function getPropertyActionErrorMessage(error: unknown, fallback: string): string {
  const message =
    typeof error === "object" && error !== null ? (error as ApiErrorEnvelope).error?.message?.trim() : undefined;
  return message || fallback;
}

/** Replaces one owner listing in the portfolio cache without disturbing list order. */
export function replaceOwnerProperty(
  portfolio: { properties: OwnerProperty[] } | undefined,
  property: OwnerProperty,
): { properties: OwnerProperty[] } | undefined {
  if (!portfolio) return portfolio;
  return {
    properties: portfolio.properties.map((current) => (current.id === property.id ? property : current)),
  };
}

/** Orchestrates Owner listing, upload, and lifecycle API operations for the workspace view. */
export function useOwnerPropertiesController() {
  const queryClient = useQueryClient();
  const lifecycleRequestInFlight = useRef(false);
  const uploadAbortController = useRef<AbortController | null>(null);
  const [form, setForm] = useState(initialForm);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [media, setMedia] = useState<{ publicId: string; version: number; secureUrl: string }[]>([]);
  const [viewingSlots, setViewingSlots] = useState<ViewingSlotFormState[]>([{ startAt: "", endAt: "", capacity: "3" }]);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<PropertyFormErrors>({});
  const [lifecycleCandidate, setLifecycleCandidate] = useState<{
    action: OwnerPropertyLifecycleAction;
    property: OwnerProperty;
  } | null>(null);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [propertyActionFeedback, setPropertyActionFeedback] = useState<PropertyActionFeedback | null>(null);
  const portfolio = useQuery({
    queryKey: queryKeys.properties.mine(),
    queryFn: ({ signal }) => getMyProperties(signal),
  });
  useEffect(() => () => uploadAbortController.current?.abort(), []);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.properties.mine() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() }),
    ]);
  const updatePortfolioProperty = (property: OwnerProperty) => {
    queryClient.setQueryData<{ properties: OwnerProperty[] }>(queryKeys.properties.mine(), (current) =>
      replaceOwnerProperty(current, property),
    );
  };
  const save = useMutation({
    mutationFn: ({ propertyId, draft }: { propertyId: string | null; draft: PropertyDraftDto }) =>
      propertyId ? updateProperty(propertyId, draft) : createProperty(draft),
    onSuccess: () => {
      setForm(initialForm);
      setLocationConfirmed(false);
      setMedia([]);
      setViewingSlots([{ startAt: "", endAt: "", capacity: "3" }]);
      setEditingPropertyId(null);
      setFormError(null);
      setFieldErrors({});
      void refresh();
    },
    onError: (error) => {
      const errors = getPropertyApiValidationErrors(error);
      setFieldErrors(errors);
      setFormError(
        Object.keys(errors).length > 0
          ? "Please correct the highlighted fields."
          : getPropertyActionErrorMessage(error, "We could not save this listing. Please try again."),
      );
    },
  });
  const submit = useMutation({
    mutationFn: (property: OwnerProperty) => submitProperty(property.id),
    onMutate: () => setPropertyActionFeedback(null),
    onSuccess: ({ property }, submittedProperty) => {
      updatePortfolioProperty(property);
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "success",
        message: `“${submittedProperty.title}” was submitted for review.`,
      });
      void refresh();
    },
    onError: (error, property) => {
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "error",
        message: getPropertyActionErrorMessage(error, "We could not submit this listing for review. Please try again."),
      });
    },
  });
  const updateViewingSlotCache = (
    propertyId: string,
    slot: OwnerProperty["viewingSlots"][number],
    scheduleRevision: number,
  ) => {
    queryClient.setQueryData<{ properties: OwnerProperty[] }>(queryKeys.properties.mine(), (current) =>
      current
        ? {
            properties: current.properties.map((property) =>
              property.id === propertyId
                ? {
                    ...property,
                    viewingSlotRevision: scheduleRevision,
                    viewingSlots: [...property.viewingSlots.filter((item) => item.id !== slot.id), slot].sort((a, b) =>
                      a.startAt.localeCompare(b.startAt),
                    ),
                  }
                : property,
            ),
          }
        : current,
    );
  };
  const addViewingSlot = useMutation({
    mutationFn: ({ property, slot }: { property: OwnerProperty; slot: ViewingSlotInputDto }) =>
      createViewingSlot(property.id, { ...slot, expectedScheduleRevision: property.viewingSlotRevision }),
    onSuccess: ({ slot, scheduleRevision }, { property }) => {
      updateViewingSlotCache(property.id, slot, scheduleRevision);
      setPropertyActionFeedback({ propertyId: property.id, tone: "success", message: "Viewing slot added." });
      void refresh();
    },
    onError: (error, { property }) =>
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "error",
        message: getPropertyActionErrorMessage(error, "We could not add this viewing slot. Refresh and try again."),
      }),
  });
  const editViewingSlot = useMutation({
    mutationFn: ({
      property,
      slotId,
      slot,
    }: {
      property: OwnerProperty;
      slotId: string;
      slot: ViewingSlotInputDto;
    }) => {
      const currentSlot = property.viewingSlots.find((candidate) => candidate.id === slotId);
      if (!currentSlot) throw new Error("Viewing slot not found. Refresh and try again.");
      return updateViewingSlot(property.id, slotId, {
        ...slot,
        expectedSlotRevision: currentSlot.revision,
        expectedScheduleRevision: property.viewingSlotRevision,
      });
    },
    onSuccess: ({ slot, scheduleRevision }, { property }) => {
      updateViewingSlotCache(property.id, slot, scheduleRevision);
      setPropertyActionFeedback({ propertyId: property.id, tone: "success", message: "Viewing slot updated." });
      void refresh();
    },
    onError: (error, { property }) =>
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "error",
        message: getPropertyActionErrorMessage(error, "We could not update this viewing slot. Refresh and try again."),
      }),
  });
  const closePropertyViewingSlot = useMutation({
    mutationFn: ({ property, slotId }: { property: OwnerProperty; slotId: string }) => {
      const currentSlot = property.viewingSlots.find((candidate) => candidate.id === slotId);
      if (!currentSlot) throw new Error("Viewing slot not found. Refresh and try again.");
      return closeViewingSlot(property.id, slotId, {
        expectedSlotRevision: currentSlot.revision,
        expectedScheduleRevision: property.viewingSlotRevision,
      });
    },
    onSuccess: ({ slot, scheduleRevision }, { property }) => {
      updateViewingSlotCache(property.id, slot, scheduleRevision);
      setPropertyActionFeedback({ propertyId: property.id, tone: "success", message: "Viewing slot closed." });
      void refresh();
    },
    onError: (error, { property }) =>
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "error",
        message: getPropertyActionErrorMessage(error, "We could not close this viewing slot. Refresh and try again."),
      }),
  });
  const scheduleAvailability = useMutation({
    mutationFn: ({ property, availableFrom }: { property: OwnerProperty; availableFrom: string }) =>
      schedulePropertyAvailability(property.id, {
        availableFrom: new Date(availableFrom).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        expectedAvailabilityRevision: property.availabilityRevision ?? 0,
      }),
    onSuccess: ({ property }) => {
      updatePortfolioProperty(property);
      void refresh();
    },
  });
  const relist = useMutation({
    mutationFn: (property: OwnerProperty) => relistProperty(property.id, property.availabilityRevision ?? 0),
    onSuccess: ({ property }) => {
      updatePortfolioProperty(property);
      void refresh();
    },
  });
  const archive = useMutation({
    mutationFn: (property: OwnerProperty) => archiveProperty(property.id),
    onMutate: () => {
      setLifecycleError(null);
      setPropertyActionFeedback(null);
    },
    onSuccess: ({ property }, archivedProperty) => {
      lifecycleRequestInFlight.current = false;
      updatePortfolioProperty(property);
      setLifecycleCandidate(null);
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "success",
        message: `“${archivedProperty.title}” was archived and removed from public discovery.`,
      });
      void refresh();
    },
    onError: (error, property) => {
      lifecycleRequestInFlight.current = false;
      const message = getPropertyActionErrorMessage(error, "We could not archive this listing. Please try again.");
      setLifecycleError(message);
      setPropertyActionFeedback({ propertyId: property.id, tone: "error", message });
    },
  });
  const restore = useMutation({
    mutationFn: (property: OwnerProperty) => restoreProperty(property.id),
    onMutate: () => {
      setLifecycleError(null);
      setPropertyActionFeedback(null);
    },
    onSuccess: ({ property }, restoredProperty) => {
      lifecycleRequestInFlight.current = false;
      updatePortfolioProperty(property);
      setLifecycleCandidate(null);
      setPropertyActionFeedback({
        propertyId: property.id,
        tone: "success",
        message: `“${restoredProperty.title}” was restored as a private draft. Edit it, then submit it for review.`,
      });
      void refresh();
    },
    onError: (error, property) => {
      lifecycleRequestInFlight.current = false;
      const message = getPropertyActionErrorMessage(
        error,
        "We could not restore this listing as a draft. Please try again.",
      );
      setLifecycleError(message);
      setPropertyActionFeedback({ propertyId: property.id, tone: "error", message });
    },
  });
  async function uploadFile(file: File) {
    setUploadError(null);
    if (isUploading) return;
    if (media.length >= 20) {
      setUploadError("A listing can include at most 20 images.");
      return;
    }
    if (!file.type.match(/^image\/(jpeg|png|webp)$/) || file.size > 10_000_000) {
      setUploadError("Choose a JPEG, PNG, or WebP image under 10 MB.");
      return;
    }
    setIsUploading(true);
    setUploadProgress(0);
    const uploadController = new AbortController();
    uploadAbortController.current = uploadController;
    try {
      const { upload } = await createUploadSignature(uploadController.signal);
      const payload = new FormData();
      payload.set("file", file);
      payload.set("api_key", upload.apiKey);
      payload.set("timestamp", String(upload.timestamp));
      payload.set("signature", upload.signature);
      payload.set("folder", upload.folder);
      payload.set("public_id", upload.publicId);
      payload.set("overwrite", "false");
      payload.set("allowed_formats", upload.signedParameters.allowedFormats);
      const uploaded = await uploadFormData<{ public_id: string; version: number }>(upload.uploadUrl, payload, {
        signal: uploadController.signal,
        onProgress: setUploadProgress,
      });
      const { asset } = await verifyUpload(uploaded.public_id, uploaded.version, uploadController.signal);
      setMedia((current) => [
        ...current,
        { publicId: asset.publicId, version: asset.version, secureUrl: asset.secureUrl },
      ]);
    } catch (error) {
      setUploadError(getPropertyUploadErrorMessage(error));
    } finally {
      uploadAbortController.current = null;
      setIsUploading(false);
    }
  }
  function saveDraft(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    let serializedSlots: ViewingSlotInputDto[] | undefined;
    if (!editingPropertyId) {
      if (viewingSlots.some((slot) => !slot.startAt || !slot.endAt || !slot.capacity)) {
        setFieldErrors({ viewingSlots: "Complete every viewing-slot field before saving." });
        setFormError("Please correct the highlighted fields.");
        return;
      }
      if (viewingSlots.some((slot) => Number.isNaN(Date.parse(slot.startAt)) || Number.isNaN(Date.parse(slot.endAt)))) {
        setFieldErrors({ viewingSlots: "Enter valid start and end times for every viewing slot." });
        setFormError("Please correct the highlighted fields.");
        return;
      }
      serializedSlots = viewingSlots.map((slot) => ({
        startAt: new Date(slot.startAt).toISOString(),
        endAt: new Date(slot.endAt).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        capacity: Number(slot.capacity),
      }));
    }
    const draft: PropertyDraftDto = {
      title: form.title,
      description: form.description,
      rentAmountMinor: Math.round(Number(form.rent) * 100),
      address: form.address,
      location: { type: "Point", coordinates: [Number(form.longitude), Number(form.latitude)] },
      type: form.type,
      bedrooms: Number(form.bedrooms),
      bathrooms: Number(form.bathrooms),
      media: media.map(({ publicId, version }) => ({ publicId, version })),
      ...(serializedSlots ? { viewingSlots: serializedSlots } : {}),
    };
    const errors = validatePropertyDraft(draft);
    if (!locationConfirmed) errors.location = "Confirm the address and pin before saving.";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      return;
    }
    setFieldErrors({});
    save.mutate({ propertyId: editingPropertyId, draft });
  }
  function startEditing(property: OwnerProperty) {
    if (property.status !== "DRAFT") return;
    const [longitude, latitude] = property.location.coordinates;
    setEditingPropertyId(property.id);
    setForm({
      title: property.title,
      description: property.description,
      rent: String(property.rentAmountMinor / 100),
      address: property.address,
      bedrooms: String(property.bedrooms),
      bathrooms: String(property.bathrooms),
      type: property.type,
      longitude: String(longitude),
      latitude: String(latitude),
    });
    setLocationConfirmed(true);
    setMedia(
      property.media.map((asset) => ({
        publicId: asset.publicId,
        version: asset.version,
        secureUrl: asset.secureUrl,
      })),
    );
    setUploadError(null);
    setFormError(null);
    setFieldErrors({});
  }
  function cancelEditing() {
    setEditingPropertyId(null);
    setForm(initialForm);
    setLocationConfirmed(false);
    setMedia([]);
    setViewingSlots([{ startAt: "", endAt: "", capacity: "3" }]);
    setUploadError(null);
    setFormError(null);
    setFieldErrors({});
  }
  function requestArchive(property: OwnerProperty) {
    if (["ARCHIVED", "DEAL_CONFIRMED"].includes(property.status) || lifecycleRequestInFlight.current) return;
    setLifecycleCandidate({ action: "ARCHIVE", property });
    setLifecycleError(null);
    setPropertyActionFeedback(null);
  }
  function requestRestore(property: OwnerProperty) {
    if (property.status !== "ARCHIVED" || lifecycleRequestInFlight.current) return;
    setLifecycleCandidate({ action: "RESTORE", property });
    setLifecycleError(null);
    setPropertyActionFeedback(null);
  }
  function cancelLifecycleAction() {
    if (lifecycleRequestInFlight.current) return;
    setLifecycleCandidate(null);
    setLifecycleError(null);
  }
  function confirmLifecycleAction() {
    if (!lifecycleCandidate || lifecycleRequestInFlight.current) return;
    lifecycleRequestInFlight.current = true;
    if (lifecycleCandidate.action === "ARCHIVE") archive.mutate(lifecycleCandidate.property);
    else restore.mutate(lifecycleCandidate.property);
  }
  function updateLocation(value: { address: string; latitude: number | string; longitude: number | string }) {
    setLocationConfirmed(false);
    setForm((current) => ({
      ...current,
      address: value.address,
      latitude: String(value.latitude),
      longitude: String(value.longitude),
    }));
  }
  return {
    form,
    setForm,
    locationConfirmed,
    updateLocation,
    confirmLocation: () => setLocationConfirmed(true),
    media,
    viewingSlots,
    setViewingSlots,
    uploadError,
    formError,
    fieldErrors,
    editingPropertyId,
    isUploading,
    uploadProgress,
    portfolio,
    save,
    submit,
    addViewingSlot,
    editViewingSlot,
    closePropertyViewingSlot,
    scheduleAvailability,
    relist,
    archive,
    restore,
    lifecycleCandidate,
    lifecycleError,
    isLifecyclePending: archive.isPending || restore.isPending,
    propertyActionFeedback,
    uploadFile,
    cancelUpload: () => uploadAbortController.current?.abort(),
    removeMedia: (index: number) => setMedia((current) => current.filter((_, mediaIndex) => mediaIndex !== index)),
    startEditing,
    cancelEditing,
    requestArchive,
    requestRestore,
    cancelLifecycleAction,
    confirmLifecycleAction,
    saveDraft,
  };
}
