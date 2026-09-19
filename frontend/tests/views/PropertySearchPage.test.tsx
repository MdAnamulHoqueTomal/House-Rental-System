import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { PropertySearchPage } from "../../src/views/pages/PropertySearchPage";

const title = "UnbrokenTitle".repeat(12);
const address = "UnbrokenAddress".repeat(33);

vi.mock("../../src/controllers/properties/use-property-search-controller", () => ({
  usePropertySearchController: () => ({
    filters: { west: 90.25, south: 23.65, east: 90.55, north: 23.9, limit: 12 },
    setFilters: vi.fn(),
    properties: [
      {
        id: "property-card-1",
        title,
        description: "A complete public description for an approved rental home.",
        rentAmountMinor: 9_999_999_999_900,
        currency: "BDT",
        address,
        location: { type: "Point", coordinates: [90.4, 23.8] },
        type: "APARTMENT",
        bedrooms: 100,
        bathrooms: 100,
        amenities: [],
        media: [],
        updatedAt: "2026-08-13T00:00:00.000Z",
      },
    ],
    markers: [
      {
        id: "property-card-1",
        title,
        address,
        location: { type: "Point", coordinates: [90.4, 23.8] },
      },
    ],
    markerMeta: { cap: 500, truncated: false },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    applyFilters: vi.fn(),
    applyMapBounds: vi.fn(() => true),
    isRefreshing: false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
}));
vi.mock("../../src/views/components/properties/PropertyDiscoveryMap", () => ({
  PropertyDiscoveryMap: ({ properties }: { properties: Array<{ title: string }> }) => (
    <div aria-label="Property map test double">{properties.map((property) => property.title).join(", ")}</div>
  ),
}));
vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: null }) }));

describe("PropertySearchPage", () => {
  afterEach(cleanup);

  it("keeps maximum-length unbroken property content inside its result card", () => {
    render(
      <MemoryRouter initialEntries={["/properties"]}>
        <PropertySearchPage />
      </MemoryRouter>,
    );

    const heading = screen.getByRole("heading", { level: 3, name: title });
    expect(heading).toHaveClass("[overflow-wrap:anywhere]");
    expect(heading.closest("article")).toHaveClass("min-w-0", "overflow-hidden");
    expect(screen.getByText(address)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(/per month/i)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByRole("link", { name: `View ${title}` })).toHaveClass("shrink-0");
  });

  it("renders the synchronized map and lets keyboard users select a property card", async () => {
    render(
      <MemoryRouter initialEntries={["/properties"]}>
        <PropertySearchPage />
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText("Property map test double")).toHaveTextContent(title);
    const select = screen.getByRole("button", { name: "Show on map" });
    await userEvent.click(select);
    expect(select).toHaveAttribute("aria-pressed", "true");
    expect(select.closest("article")).toHaveClass("border-[var(--color-border-strong)]");
  });
});
