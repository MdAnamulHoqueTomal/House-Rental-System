import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { PublicPropertyDetailPage } from "../../src/views/pages/PublicPropertyDetailPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("../../src/controllers/properties/use-public-property-controller", () => ({
  usePublicPropertyController: () => controllerMock.value,
}));
vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: null }) }));

describe("PublicPropertyDetailPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = {
      property: {
        isLoading: false,
        isError: false,
        isSuccess: true,
        data: {
          property: {
            id: "property-1",
            availability: "AVAILABLE",
            title: "Public family apartment",
            description: "A complete public description for an approved rental home.",
            rentAmountMinor: 125_000,
            currency: "BDT",
            address: "Dhanmondi, Dhaka",
            location: { type: "Point", coordinates: [90.4, 23.8] },
            type: "APARTMENT",
            bedrooms: 2,
            bathrooms: 2,
            amenities: ["Lift", "Generator"],
            media: [{ secureUrl: "https://example.com/property.webp" }],
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
        },
      },
      user: null,
      requestVisit: { isPending: false, isSuccess: false, mutate: vi.fn() },
      hasActiveRequest: false,
      requestError: null,
    };
  });

  it("renders an approved listing without operational moderation data", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Public family apartment" })).toBeInTheDocument();
    expect(screen.getByText("Dhanmondi, Dhaka")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Amenities" })).toBeInTheDocument();
    expect(screen.queryByText("PENDING_REVIEW")).not.toBeInTheDocument();
  });

  it("keeps long unbroken listing content readable within the detail card", () => {
    const title = "UnbrokenTitle".repeat(12);
    const address = "UnbrokenAddress".repeat(33);
    const description = "UnbrokenDescription".repeat(250);
    const amenity = "UnbrokenAmenity".repeat(6);
    const current = controllerMock.value as {
      property: { data: { property: Record<string, unknown> } };
    };
    controllerMock.value = {
      property: {
        ...current.property,
        data: {
          property: {
            ...current.property.data.property,
            title,
            address,
            description,
            amenities: [amenity],
          },
        },
      },
    };

    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: title })).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(address)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(description)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(`• ${amenity}`)).toHaveClass("[overflow-wrap:anywhere]");
  });

  it("shows a non-enumerating unavailable state for hidden listings", () => {
    controllerMock.value = {
      property: { isLoading: false, isError: true, isSuccess: false },
      errorState: { kind: "unavailable" },
    };
    renderPage();

    expect(screen.getByRole("heading", { name: "This home is not publicly available." })).toBeInTheDocument();
  });

  it("shows safe retry feedback for a recoverable service failure", () => {
    controllerMock.value = {
      property: { isLoading: false, isError: true, isSuccess: false, refetch: vi.fn() },
      errorState: { kind: "recoverable", message: "The service is temporarily unavailable." },
    };
    renderPage();

    expect(screen.getByRole("heading", { name: "This home could not be loaded." })).toBeInTheDocument();
    expect(screen.getByText("The service is temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("lets only an approved Client submit the mediated visit request", () => {
    const current = controllerMock.value as Record<string, unknown>;
    const mutate = vi.fn();
    controllerMock.value = {
      ...current,
      user: { role: "CLIENT", verificationStatus: "APPROVED" },
      requestVisit: { isPending: false, isSuccess: false, mutate },
    };

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Request a mediated visit" }));

    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("selects an available Owner slot and prevents choosing a full slot", () => {
    const current = controllerMock.value as {
      property: { data: { property: Record<string, unknown> } };
    };
    const mutate = vi.fn();
    const fullSlot = {
      id: "slot-full",
      startAt: "2030-09-05T04:00:00.000Z",
      endAt: "2030-09-05T05:00:00.000Z",
      timezone: "Asia/Dhaka",
      capacity: 3,
      remainingCapacity: 0,
      revision: 0,
    };
    const availableSlot = {
      ...fullSlot,
      id: "slot-available",
      startAt: "2030-09-05T09:00:00.000Z",
      endAt: "2030-09-05T10:00:00.000Z",
      remainingCapacity: 2,
    };
    controllerMock.value = {
      ...current,
      property: {
        ...current.property,
        data: { property: { ...current.property.data.property, viewingSlots: [fullSlot, availableSlot] } },
      },
      user: { role: "CLIENT", verificationStatus: "APPROVED" },
      requestVisit: { isPending: false, isSuccess: false, mutate },
      hasActiveRequest: false,
      requestError: null,
    };

    renderPage();
    const slots = screen.getAllByRole("radio");
    expect(slots[0]).toBeDisabled();
    expect(slots[1]).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Request selected time" }));

    expect(mutate).toHaveBeenCalledWith(availableSlot);
  });

  it("directs an unverified Client to verification instead of submitting", () => {
    const current = controllerMock.value as Record<string, unknown>;
    controllerMock.value = {
      ...current,
      user: { role: "CLIENT", verificationStatus: "PENDING" },
    };

    renderPage();

    expect(screen.getByRole("link", { name: "Complete Client verification" })).toHaveAttribute("href", "/verification");
    expect(screen.queryByRole("button", { name: "Request a mediated visit" })).not.toBeInTheDocument();
  });

  it("blocks new requests when a property is reserved", () => {
    const current = controllerMock.value as { property: { data: { property: Record<string, unknown> } } };
    controllerMock.value = {
      ...current,
      property: {
        ...current.property,
        data: { property: { ...current.property.data.property, availability: "RESERVED" } },
      },
      user: { role: "CLIENT", verificationStatus: "APPROVED" },
    };

    renderPage();

    expect(screen.getByText("Already booked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request a mediated visit" })).not.toBeInTheDocument();
  });

  it("links an existing active request to participant tracking", () => {
    const current = controllerMock.value as Record<string, unknown>;
    controllerMock.value = {
      ...current,
      user: { role: "CLIENT", verificationStatus: "APPROVED" },
      hasActiveRequest: true,
    };

    renderPage();

    expect(screen.getByRole("link", { name: "Track it in My Visits" })).toHaveAttribute("href", "/my-visits");
  });
});

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/properties/property-1"]}>
      <PublicPropertyDetailPage />
    </MemoryRouter>,
  );
}
