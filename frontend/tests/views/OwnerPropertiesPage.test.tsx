import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OwnerProperty } from "../../src/models/api/property.api";
import { OwnerPropertiesPage } from "../../src/views/pages/OwnerPropertiesPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("../../src/controllers/properties/use-owner-properties-controller", () => ({
  useOwnerPropertiesController: () => controllerMock.value,
}));

const activeProperty = ownerProperty({ status: "ACTIVE", title: "Approved family apartment" });

describe("OwnerPropertiesPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = createControllerState();
  });

  it("explains why an active listing cannot be edited and starts archive confirmation", async () => {
    const user = userEvent.setup();
    const state = createControllerState();
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    expect(screen.queryByRole("button", { name: `Edit ${activeProperty.title}` })).not.toBeInTheDocument();
    expect(screen.getByText(/Editing is locked to preserve the reviewed public record/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: `Archive ${activeProperty.title}` }));
    expect(state.requestArchive).toHaveBeenCalledWith(activeProperty);
  });

  it("requires explicit confirmation and supports keyboard cancellation for a terminal archive", async () => {
    const user = userEvent.setup();
    const state = createControllerState({ lifecycleCandidate: { action: "ARCHIVE", property: activeProperty } });
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    const dialog = screen.getByRole("alertdialog", { name: `Archive “${activeProperty.title}”?` });
    expect(dialog).toHaveTextContent("restore it later as a private draft");
    expect(screen.getByRole("button", { name: "Keep listing" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(state.cancelLifecycleAction).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Archive listing" }));
    expect(state.confirmLifecycleAction).toHaveBeenCalledTimes(1);
  });

  it("renders an exact archive failure beside the affected listing and inside the dialog", () => {
    const message = "A confirmed deal prevents this listing from being archived.";
    controllerMock.value = createControllerState({
      lifecycleCandidate: { action: "ARCHIVE", property: activeProperty },
      lifecycleError: message,
      propertyActionFeedback: { propertyId: activeProperty.id, tone: "error", message },
    });
    render(<OwnerPropertiesPage />);

    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(screen.getAllByText(message)).toHaveLength(2);
  });

  it("keeps draft edit and submit actions available with property-scoped handlers", async () => {
    const user = userEvent.setup();
    const draft = ownerProperty({ status: "DRAFT", title: "Editable owner draft" });
    const state = createControllerState({
      portfolio: portfolioState([draft]),
    });
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    await user.click(screen.getByRole("button", { name: `Edit ${draft.title}` }));
    expect(state.startEditing).toHaveBeenCalledWith(draft);

    await user.click(screen.getByRole("button", { name: `Submit ${draft.title} for review` }));
    expect(state.submit.mutate).toHaveBeenCalledWith(draft);
  });

  it("does not offer editing for a flagged listing the backend will not let the Owner edit", () => {
    const flagged = ownerProperty({ status: "FLAGGED", title: "Flagged owner listing" });
    controllerMock.value = createControllerState({ portfolio: portfolioState([flagged]) });
    render(<OwnerPropertiesPage />);

    expect(screen.queryByRole("button", { name: `Edit ${flagged.title}` })).not.toBeInTheDocument();
    expect(screen.getByText(/Editing is locked until the platform Super Admin resolves the flag/)).toBeInTheDocument();
  });

  it("lets an Owner add a future viewing slot from an eligible listing", async () => {
    const user = userEvent.setup();
    const addViewingSlot = { isPending: false, mutate: vi.fn() };
    const state = createControllerState({ addViewingSlot });
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    const manager = screen.getByRole("region", { name: `Viewing slots for ${activeProperty.title}` });
    await user.click(within(manager).getByRole("button", { name: "Add time" }));
    const startAt = localInputFromNow(48);
    const endAt = localInputFromNow(49);
    fireEvent.change(within(manager).getByLabelText("Start"), { target: { value: startAt } });
    fireEvent.change(within(manager).getByLabelText("End"), { target: { value: endAt } });
    await user.clear(within(manager).getByLabelText("Client capacity"));
    await user.type(within(manager).getByLabelText("Client capacity"), "3");
    await user.click(within(manager).getAllByRole("button", { name: "Add time" })[1]!);

    expect(addViewingSlot.mutate).toHaveBeenCalledWith({
      property: activeProperty,
      slot: expect.objectContaining({ capacity: 3, timezone: expect.any(String) }),
    });
  });

  it("associates field validation errors with their controls and keeps form grids usable on phones", () => {
    controllerMock.value = createControllerState({
      fieldErrors: { title: "Use at least five characters.", media: "Add one verified image." },
    });
    render(<OwnerPropertiesPage />);

    const title = screen.getByLabelText("Property title");
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(title).toHaveAccessibleDescription("Use at least five characters.");
    expect(screen.getByText("Add one verified image.")).toHaveAttribute("role", "alert");
    expect(title.closest("form")).toContainElement(title);
    expect(title.closest("form")?.querySelectorAll(".sm\\:grid-cols-2")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Confirm address and pin" })).toBeInTheDocument();
  });

  it("offers archived listings a private restore-to-draft path", async () => {
    const user = userEvent.setup();
    const archived = ownerProperty({
      status: "ARCHIVED",
      title: "Archived owner apartment",
      archivedAt: "2026-08-14T00:00:00.000Z",
    });
    const state = createControllerState({ portfolio: portfolioState([archived]) });
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    expect(
      screen.getByText(/Restore it as a private draft to edit and submit it for review again/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Restore ${archived.title} as draft` }));
    expect(state.requestRestore).toHaveBeenCalledWith(archived);
  });

  it("explains that a restored draft remains private until a new approval", async () => {
    const user = userEvent.setup();
    const archived = ownerProperty({ status: "ARCHIVED", title: "Archived owner apartment" });
    const state = createControllerState({ lifecycleCandidate: { action: "RESTORE", property: archived } });
    controllerMock.value = state;
    render(<OwnerPropertiesPage />);

    const dialog = screen.getByRole("alertdialog", { name: `Restore “${archived.title}”?` });
    expect(dialog).toHaveTextContent(
      "stay hidden until you edit it, submit it, and an authorized reviewer approves it again",
    );
    await user.click(screen.getByRole("button", { name: "Restore as draft" }));
    expect(state.confirmLifecycleAction).toHaveBeenCalledTimes(1);
  });
});

function localInputFromNow(offsetHours: number) {
  const date = new Date(Date.now() + offsetHours * 3_600_000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function createControllerState(overrides: Record<string, unknown> = {}) {
  return {
    form: {
      title: "",
      description: "",
      rent: "",
      address: "",
      bedrooms: "1",
      bathrooms: "1",
      type: "APARTMENT",
      longitude: "",
      latitude: "",
    },
    setForm: vi.fn(),
    locationConfirmed: false,
    updateLocation: vi.fn(),
    confirmLocation: vi.fn(),
    media: [],
    uploadError: null,
    formError: null,
    fieldErrors: {},
    editingPropertyId: null,
    isUploading: false,
    portfolio: portfolioState([activeProperty]),
    save: { isPending: false },
    submit: { isPending: false, variables: undefined, mutate: vi.fn() },
    addViewingSlot: { isPending: false, mutate: vi.fn() },
    editViewingSlot: { isPending: false, mutate: vi.fn() },
    closePropertyViewingSlot: { isPending: false, mutate: vi.fn() },
    archive: { isPending: false, mutate: vi.fn() },
    restore: { isPending: false, mutate: vi.fn() },
    lifecycleCandidate: null,
    lifecycleError: null,
    isLifecyclePending: false,
    propertyActionFeedback: null,
    uploadFile: vi.fn(),
    removeMedia: vi.fn(),
    startEditing: vi.fn(),
    cancelEditing: vi.fn(),
    requestArchive: vi.fn(),
    requestRestore: vi.fn(),
    cancelLifecycleAction: vi.fn(),
    confirmLifecycleAction: vi.fn(),
    saveDraft: vi.fn(),
    ...overrides,
  };
}

function portfolioState(properties: OwnerProperty[]) {
  return {
    isLoading: false,
    isError: false,
    isSuccess: true,
    data: { properties },
  };
}

function ownerProperty(overrides: Partial<OwnerProperty>): OwnerProperty {
  return {
    id: "property-owner-active",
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
