import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { PropertyReviewPage } from "../../src/views/pages/PropertyReviewPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("../../src/controllers/properties/use-property-review-controller", () => ({
  usePropertyReviewController: () => controllerMock.value,
  getPropertyReviewErrorMessage: () => "The review queue could not be loaded.",
}));

const property = {
  id: "property-1",
  ownerUserId: "owner-1",
  owner: { id: "owner-1", name: "Verified Owner", email: "owner@example.com" },
  title: "Reviewed family apartment",
  description: "A detailed description suitable for an authorized listing review.",
  rentAmountMinor: 125_000,
  currency: "BDT",
  address: "Dhanmondi, Dhaka",
  location: { type: "Point", coordinates: [90.4, 23.8] },
  type: "APARTMENT",
  bedrooms: 2,
  bathrooms: 2,
  amenities: ["Lift"],
  media: [{ secureUrl: "https://example.com/property.webp" }],
  updatedAt: "2026-08-13T00:00:00.000Z",
  createdAt: "2026-08-13T00:00:00.000Z",
  status: "PENDING_REVIEW",
  reviewReason: null,
  termsAcceptedAt: "2026-08-13T00:00:00.000Z",
  reviewedAt: null,
  archivedAt: null,
} as const;

describe("PropertyReviewPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = createControllerState();
  });

  it("shows listing evidence and exposes explicit approve/reject decisions", async () => {
    const user = userEvent.setup();
    const state = createControllerState();
    controllerMock.value = state;
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Property review queue" })).toBeInTheDocument();
    expect(screen.getByText("Verified Owner")).toBeInTheDocument();
    expect(
      screen.getByText((_, element) =>
        Boolean(element?.tagName === "P" && element.textContent?.includes("owner@example.com")),
      ),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Reviewed family apartment review image 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Approve & publish" }));
    expect(state.decide).toHaveBeenCalledWith("APPROVE");

    await user.type(screen.getByLabelText("Rejection reason"), "Address needs more detail.");
    await user.click(screen.getByRole("button", { name: "Reject" }));
    expect(state.decide).toHaveBeenCalledWith("REJECT");
  });

  it("renders the completed empty-queue state", () => {
    controllerMock.value = createControllerState({
      queue: {
        isLoading: false,
        isError: false,
        isSuccess: true,
        isFetching: false,
        data: { properties: [] },
        error: null,
        refetch: vi.fn(),
      },
      selectedProperty: null,
    });
    renderPage();

    expect(screen.getByRole("heading", { name: "No listings are waiting." })).toBeInTheDocument();
    expect(screen.getByText("Select a listing to review.")).toBeInTheDocument();
  });

  it("contains maximum-length unbroken review content inside cards and the decision panel", () => {
    const title = "LongTitle".repeat(17);
    const description = "LongDescription".repeat(300);
    const address = "LongAddress".repeat(45);
    const ownerName = "LongOwner".repeat(20);
    const ownerEmail = `${"longemail".repeat(25)}@example.com`;
    const overflowingProperty = {
      ...property,
      title,
      description,
      address,
      owner: { ...property.owner, name: ownerName, email: ownerEmail },
    };
    controllerMock.value = createControllerState({
      queue: {
        isLoading: false,
        isError: false,
        isSuccess: true,
        isFetching: false,
        data: { properties: [overflowingProperty] },
        error: null,
        refetch: vi.fn(),
      },
      selectedProperty: overflowingProperty,
    });
    renderPage();

    const headings = screen.getAllByRole("heading", { level: 2, name: title });
    expect(headings).toHaveLength(2);
    for (const heading of headings) expect(heading).toHaveClass("[overflow-wrap:anywhere]");
    expect(headings[0]?.closest("article")).toHaveClass("min-w-0", "overflow-hidden");
    expect(screen.getByText(description)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(address)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(`Submitted by ${ownerName} · ${ownerEmail}`)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByLabelText("Rejection reason")).toHaveClass("max-w-full", "[overflow-wrap:anywhere]");
  });

  it("stacks publication decisions on narrow screens without changing their accessible names", () => {
    renderPage();

    const approve = screen.getByRole("button", { name: "Approve & publish" });
    expect(approve.parentElement).toHaveClass("grid-cols-1", "sm:grid-cols-2");
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });
});

function createControllerState(overrides: Record<string, unknown> = {}) {
  return {
    queue: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      isFetching: false,
      data: { properties: [property] },
      error: null,
      refetch: vi.fn(),
    },
    review: { isPending: false },
    selectedProperty: property,
    rejectionReason: "",
    setRejectionReason: vi.fn(),
    actionError: null,
    successMessage: null,
    openProperty: vi.fn(),
    decide: vi.fn(),
    ...overrides,
  };
}

function renderPage() {
  render(
    <MemoryRouter>
      <PropertyReviewPage />
    </MemoryRouter>,
  );
}
