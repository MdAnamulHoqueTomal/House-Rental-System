import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OwnerProperty } from "../../src/models/api/property.api";
import { queryKeys } from "../../src/models/query-keys";

const apiMocks = vi.hoisted(() => ({
  archiveProperty: vi.fn(),
  createProperty: vi.fn(),
  createUploadSignature: vi.fn(),
  getMyProperties: vi.fn(),
  restoreProperty: vi.fn(),
  submitProperty: vi.fn(),
  updateProperty: vi.fn(),
  verifyUpload: vi.fn(),
}));

vi.mock("../../src/models/api/property.api", () => apiMocks);

import {
  getPropertyApiValidationErrors,
  getPropertyActionErrorMessage,
  getPropertyUploadErrorMessage,
  replaceOwnerProperty,
  useOwnerPropertiesController,
  validatePropertyDraft,
} from "../../src/controllers/properties/use-owner-properties-controller";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getPropertyUploadErrorMessage", () => {
  it("instructs an unapproved house owner to complete verification", () => {
    expect(getPropertyUploadErrorMessage({ error: { code: "VERIFICATION_REQUIRED" } })).toContain(
      "house-owner verification must be approved",
    );
  });

  it("identifies a backend origin allowlist failure without exposing implementation details", () => {
    expect(getPropertyUploadErrorMessage({ error: { code: "FORBIDDEN_ORIGIN" } })).toContain(
      "allowlist this site's exact URL",
    );
  });

  it("prompts for a new sign-in when the upload request is unauthenticated", () => {
    expect(getPropertyUploadErrorMessage({ error: { code: "UNAUTHORIZED" } })).toContain("Sign in again");
  });

  it("does not expose unexpected API errors to the user", () => {
    expect(
      getPropertyUploadErrorMessage({ error: { code: "CLOUDINARY_INTERNAL_ERROR", message: "secret detail" } }),
    ).toBe("Upload failed. Please retry with a different image.");
  });
});

describe("property draft validation", () => {
  const validDraft = {
    title: "Sunny apartment",
    description: "A suitably detailed apartment listing for a prospective tenant.",
    rentAmountMinor: 22_000,
    address: "11 Main Street, Dhaka",
    location: { type: "Point" as const, coordinates: [90.4125, 23.8103] as [number, number] },
    type: "APARTMENT" as const,
    bedrooms: 2,
    bathrooms: 1,
    media: [{ publicId: "property-image", version: 1 }],
  };

  it("prevents an invalid draft with the same message used by the API", () => {
    expect(validatePropertyDraft({ ...validDraft, title: "AA" })).toEqual({
      title: "Property title must be at least 5 characters.",
    });
  });

  it("enforces the API image cap before a listing request is sent", () => {
    expect(
      validatePropertyDraft({ ...validDraft, media: Array.from({ length: 21 }, () => validDraft.media[0]!) }),
    ).toEqual({
      media: "A listing can include at most 20 images.",
    });
  });

  it("maps authoritative API validation details to the correct form control", () => {
    expect(
      getPropertyApiValidationErrors({
        error: {
          code: "VALIDATION_FAILED",
          details: [{ field: "location.coordinates.0", message: "Longitude must be between -180 and 180." }],
        },
      }),
    ).toEqual({ longitude: "Longitude must be between -180 and 180." });
  });
});

describe("owner property lifecycle actions", () => {
  it("preserves an authoritative backend action message and falls back for non-API failures", () => {
    expect(
      getPropertyActionErrorMessage(
        { error: { code: "PROPERTY_ARCHIVE_RESTRICTED", message: "A confirmed deal prevents archiving." } },
        "Fallback",
      ),
    ).toBe("A confirmed deal prevents archiving.");
    expect(getPropertyActionErrorMessage(new Error("network detail"), "Please retry.")).toBe("Please retry.");
  });

  it("replaces only the affected listing in the owner cache", () => {
    const first = ownerProperty({ id: "property-1", title: "First draft" });
    const second = ownerProperty({ id: "property-2", title: "Second draft" });
    const archived = ownerProperty({ ...first, status: "ARCHIVED", archivedAt: "2026-08-14T00:00:00.000Z" });

    expect(replaceOwnerProperty({ properties: [first, second] }, archived)).toEqual({
      properties: [archived, second],
    });
  });

  it("archives only after confirmation and exposes the updated property immediately", async () => {
    const active = ownerProperty({ status: "ACTIVE", title: "Approved family apartment" });
    const archived = ownerProperty({
      ...active,
      status: "ARCHIVED",
      archivedAt: "2026-08-14T00:00:00.000Z",
    });
    apiMocks.getMyProperties
      .mockResolvedValueOnce({ properties: [active] })
      .mockResolvedValue({ properties: [archived] });
    apiMocks.archiveProperty.mockResolvedValue({ property: archived });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useOwnerPropertiesController(), { wrapper });

    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));
    act(() => result.current.requestArchive(active));
    expect(result.current.lifecycleCandidate).toEqual({ action: "ARCHIVE", property: active });
    expect(apiMocks.archiveProperty).not.toHaveBeenCalled();

    act(() => {
      result.current.confirmLifecycleAction();
      result.current.confirmLifecycleAction();
    });
    await waitFor(() => expect(result.current.archive.isSuccess).toBe(true));

    expect(apiMocks.archiveProperty).toHaveBeenCalledOnce();
    expect(apiMocks.archiveProperty).toHaveBeenCalledWith(active.id);
    expect(queryClient.getQueryData(queryKeys.properties.mine())).toEqual({ properties: [archived] });
    expect(result.current.lifecycleCandidate).toBeNull();
    expect(result.current.propertyActionFeedback).toEqual({
      propertyId: active.id,
      tone: "success",
      message: `“${active.title}” was archived and removed from public discovery.`,
    });
  });

  it("keeps the listing unchanged and displays the API error when archive fails", async () => {
    const active = ownerProperty({ status: "ACTIVE", title: "Approved family apartment" });
    const message = "A confirmed deal prevents this listing from being archived.";
    apiMocks.getMyProperties.mockResolvedValue({ properties: [active] });
    apiMocks.archiveProperty.mockRejectedValue({
      error: { code: "PROPERTY_ARCHIVE_RESTRICTED", message },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useOwnerPropertiesController(), { wrapper });

    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));
    act(() => result.current.requestArchive(active));
    act(() => result.current.confirmLifecycleAction());
    await waitFor(() => expect(result.current.archive.isError).toBe(true));

    expect(queryClient.getQueryData(queryKeys.properties.mine())).toEqual({ properties: [active] });
    expect(result.current.lifecycleCandidate).toEqual({ action: "ARCHIVE", property: active });
    expect(result.current.lifecycleError).toBe(message);
    expect(result.current.propertyActionFeedback).toEqual({
      propertyId: active.id,
      tone: "error",
      message,
    });
  });

  it("restores an archived listing as a private draft and prevents duplicate requests", async () => {
    const archived = ownerProperty({
      status: "ARCHIVED",
      title: "Archived family apartment",
      archivedAt: "2026-08-14T00:00:00.000Z",
    });
    const draft = ownerProperty({ ...archived, status: "DRAFT", archivedAt: null });
    apiMocks.getMyProperties
      .mockResolvedValueOnce({ properties: [archived] })
      .mockResolvedValue({ properties: [draft] });
    apiMocks.restoreProperty.mockResolvedValue({ property: draft });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useOwnerPropertiesController(), { wrapper });

    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));
    act(() => result.current.requestRestore(archived));
    expect(result.current.lifecycleCandidate).toEqual({ action: "RESTORE", property: archived });

    act(() => {
      result.current.confirmLifecycleAction();
      result.current.confirmLifecycleAction();
    });
    await waitFor(() => expect(result.current.restore.isSuccess).toBe(true));

    expect(apiMocks.restoreProperty).toHaveBeenCalledOnce();
    expect(apiMocks.restoreProperty).toHaveBeenCalledWith(archived.id);
    expect(queryClient.getQueryData(queryKeys.properties.mine())).toEqual({ properties: [draft] });
    expect(result.current.lifecycleCandidate).toBeNull();
    expect(result.current.propertyActionFeedback).toEqual({
      propertyId: archived.id,
      tone: "success",
      message: `“${archived.title}” was restored as a private draft. Edit it, then submit it for review.`,
    });
  });
});

describe("owner listing edits", () => {
  const draftPayload = {
    title: "Sunny apartment",
    description: "A suitably detailed apartment listing for a prospective tenant.",
    rentAmountMinor: 22_000,
    address: "11 Main Street, Dhaka",
    location: { type: "Point" as const, coordinates: [90.4125, 23.8103] as [number, number] },
    type: "APARTMENT" as const,
    bedrooms: 2,
    bathrooms: 1,
  };

  function setup() {
    apiMocks.getMyProperties.mockResolvedValue({ properties: [] });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    return renderHook(() => useOwnerPropertiesController(), { wrapper });
  }

  it("shows the server's actual reason when saving an edit fails", async () => {
    const message = "Only draft listings can be edited.";
    apiMocks.updateProperty.mockRejectedValue({ error: { code: "PROPERTY_NOT_EDITABLE", message, details: [] } });
    const { result } = setup();
    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));

    act(() => result.current.save.mutate({ propertyId: "property-1", draft: draftPayload }));
    await waitFor(() => expect(result.current.save.isError).toBe(true));

    expect(result.current.formError).toBe(message);
  });

  it("falls back to a generic message when the failure carries no API message", async () => {
    apiMocks.updateProperty.mockRejectedValue(new Error("boom"));
    const { result } = setup();
    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));

    act(() => result.current.save.mutate({ propertyId: "property-1", draft: draftPayload }));
    await waitFor(() => expect(result.current.save.isError).toBe(true));

    expect(result.current.formError).toBe("We could not save this listing. Please try again.");
  });

  it("only opens the edit form for draft listings, matching the backend edit policy", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.portfolio.isSuccess).toBe(true));

    act(() => result.current.startEditing(ownerProperty({ status: "FLAGGED" })));
    expect(result.current.editingPropertyId).toBeNull();

    act(() => result.current.startEditing(ownerProperty({ status: "DRAFT" })));
    expect(result.current.editingPropertyId).toBe("property-owner-1");
  });
});

function ownerProperty(overrides: Partial<OwnerProperty>): OwnerProperty {
  return {
    id: "property-owner-1",
    ownerUserId: "owner-1",
    title: "Owner apartment",
    description: "A detailed owner listing used to verify lifecycle actions.",
    rentAmountMinor: 125_000,
    currency: "BDT",
    address: "Dhanmondi, Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Lift"],
    media: [],
    status: "DRAFT",
    reviewReason: null,
    termsAcceptedAt: null,
    reviewedAt: null,
    archivedAt: null,
    availability: "UNAVAILABLE",
    viewingSlotRevision: 0,
    viewingSlots: [],
    createdAt: "2026-08-13T00:00:00.000Z",
    updatedAt: "2026-08-13T00:00:00.000Z",
    ...overrides,
  };
}
