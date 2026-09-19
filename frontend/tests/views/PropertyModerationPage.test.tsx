import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PropertyModerationPage } from "../../src/views/pages/PropertyModerationPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/controllers/properties/use-property-moderation-controller", () => ({
  usePropertyModerationController: () => controllerMock.value,
}));

const activeProperty = {
  id: "active-1",
  title: "Active safety review home",
  owner: { id: "owner-1", name: "Owner One", email: "owner@example.com" },
  rentAmountMinor: 100_000,
  address: "Dhaka",
};
const flaggedProperty = {
  ...activeProperty,
  id: "flagged-1",
  title: "Flagged safety review home",
  flagContext: {
    reason: "Images appear to represent another address.",
    flaggedAt: "2026-09-04T00:00:00.000Z",
    flaggedBy: { id: "admin-1", name: "Fraud Reviewer", email: "reviewer@example.com" },
  },
};

describe("PropertyModerationPage", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    controllerMock.value = state();
  });

  it("lets a scoped Admin submit a reasoned flag without exposing final controls", async () => {
    const user = userEvent.setup();
    const current = state();
    controllerMock.value = current;
    renderPage();

    expect(screen.getByRole("heading", { name: "Property safety moderation" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide and flag property" }));
    expect(current.submitFlag).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Restore publicly" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive listing" })).not.toBeInTheDocument();
  });

  it("shows flag context and confirmed final controls only to the Super Admin", async () => {
    const user = userEvent.setup();
    const current = state({ isSuperAdmin: true, selectedFlagged: flaggedProperty });
    controllerMock.value = current;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();

    expect(screen.getByText(/Images appear to represent another address/)).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1 · 1 flagged")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restore publicly" }));
    await user.click(screen.getByRole("button", { name: "Archive listing" }));
    expect(current.resolveFlag).toHaveBeenNthCalledWith(1, "RESTORE");
    expect(current.resolveFlag).toHaveBeenNthCalledWith(2, "ARCHIVE");
  });
});

function state(overrides: Record<string, unknown> = {}) {
  return {
    isSuperAdmin: false,
    flaggedPage: 1,
    setFlaggedPage: vi.fn(),
    flaggedTotalPages: 1,
    inventory: query([activeProperty]),
    flaggedQueue: query([flaggedProperty]),
    flagMutation: { isPending: false },
    resolutionMutation: { isPending: false },
    selectedActive: activeProperty,
    selectedFlagged: null,
    flagReason: "A specific safety concern.",
    setFlagReason: vi.fn(),
    resolutionReason: "A complete final review reason.",
    setResolutionReason: vi.fn(),
    actionError: null,
    successMessage: null,
    selectActive: vi.fn(),
    selectFlagged: vi.fn(),
    submitFlag: vi.fn(),
    resolveFlag: vi.fn(),
    ...overrides,
  };
}

function query(properties: unknown[]) {
  return {
    isLoading: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    data: { properties, pagination: { page: 1, limit: 25, total: properties.length } },
    refetch: vi.fn(),
  };
}

function renderPage() {
  render(
    <MemoryRouter>
      <PropertyModerationPage />
    </MemoryRouter>,
  );
}
