import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicProperty } from "../../src/models/api/property.api";
import { HomePage } from "../../src/views/pages/HomePage";

const mocks = vi.hoisted(() => ({ searchProperties: vi.fn() }));
vi.mock("../../src/models/api/property.api", () => ({ searchProperties: mocks.searchProperties }));
vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: null }) }));

describe("HomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchProperties.mockResolvedValue(publicSearchResponse());
  });
  afterEach(cleanup);

  it("preserves the marketing page while rendering only real available listings and canonical links", async () => {
    renderHome();

    expect(
      screen.getByRole("heading", { level: 1, name: "We Preserve Values & Create Spaces For Tomorrow" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Family ownership. Reimagined.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Apartments" })).toHaveAttribute("href", "/properties");
    expect(screen.getByRole("link", { name: "Contact Us" })).toHaveAttribute(
      "href",
      "mailto:support@rentalplatform.io",
    );
    expect(document.querySelector('[data-figma-node-id="2661:2188"] img')).toHaveAttribute(
      "src",
      "/media/figma-home/hero-home-1920.jpg",
    );
    expect(screen.getAllByRole("link", { name: "Properties" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Properties" })[0]).toHaveAttribute("href", "/properties");
    expect(screen.getAllByRole("link", { name: "How it works" })[0]).toHaveAttribute("href", "/#process");
    const primaryNavigation = within(screen.getByRole("navigation", { name: "Public pages" }));
    expect(primaryNavigation.queryByRole("link", { name: "Map" })).not.toBeInTheDocument();
    expect(primaryNavigation.queryByRole("link", { name: "Pricing" })).not.toBeInTheDocument();
    expect(primaryNavigation.queryByRole("link", { name: "Support" })).not.toBeInTheDocument();
    expect(screen.getByText("Login")).toBeInTheDocument();

    expect(await screen.findByRole("heading", { level: 3, name: "Live available home 1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "More available homes" })).toBeInTheDocument();
    expect(screen.getAllByText(/per month$/i)).toHaveLength(5);
    expect(screen.queryByText("Live available home 6")).not.toBeInTheDocument();
    expect(screen.queryByText("Reserved home")).not.toBeInTheDocument();
    expect(screen.queryByText("Lakeview family apartment")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View featured home" })).toHaveAttribute(
      "href",
      "/properties/live-property-1",
    );
    expect(screen.getByRole("link", { name: "View Live available home 2" })).toHaveAttribute(
      "href",
      "/properties/live-property-2",
    );
    expect(screen.getByRole("img", { name: "Live available home 1 has no public image" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Live available home 2 exterior" })).toHaveAttribute(
      "src",
      "https://res.cloudinary.com/test/image/upload/live-property-2.webp",
    );
    expect(document.body).not.toHaveTextContent(/\/mo\b|\bMo\b/);
    expect(screen.getByRole("heading", { level: 2, name: /Simple steps to find your new home/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Frequently asked questions/i })).toBeInTheDocument();
  });

  it("states an empty live inventory honestly without restoring dummy properties", async () => {
    mocks.searchProperties.mockResolvedValue({
      properties: [],
      nextCursor: null,
      markers: [],
      markerMeta: { cap: 500, truncated: false },
    });

    renderHome();

    expect(await screen.findByRole("heading", { name: "No homes are currently available." })).toBeInTheDocument();
    expect(screen.queryByText("Birchview residence")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "More available homes" })).not.toBeInTheDocument();
  });

  it("shows stable loading and retryable failure states", async () => {
    mocks.searchProperties.mockImplementation(() => new Promise(() => undefined));
    const firstRender = renderHome();
    expect(screen.getByRole("status")).toHaveTextContent("Loading current properties…");
    firstRender.unmount();

    mocks.searchProperties.mockRejectedValueOnce(new Error("network unavailable"));
    renderHome();
    expect(await screen.findByRole("alert")).toHaveTextContent("Live homes could not be loaded.");

    mocks.searchProperties.mockResolvedValueOnce(publicSearchResponse());
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Live available home 1" })).toBeInTheDocument();
  });
});

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  }
  return render(<HomePage />, { wrapper: Wrapper });
}

function publicSearchResponse() {
  const properties = [
    ...Array.from({ length: 6 }, (_, index) => propertyFixture(index + 1)),
    propertyFixture(7, "RESERVED", "Reserved home"),
  ];
  return { properties, nextCursor: null, markers: [], markerMeta: { cap: 500, truncated: false } };
}

function propertyFixture(
  sequence: number,
  availability: PublicProperty["availability"] = "AVAILABLE",
  title = `Live available home ${sequence}`,
): PublicProperty {
  return {
    id: `live-property-${sequence}`,
    title,
    description: "A real, reviewed public listing used by the landing page.",
    rentAmountMinor: sequence * 100_000,
    currency: "BDT",
    address: `Address ${sequence}, Dhaka`,
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
    amenities: [],
    media:
      sequence === 2
        ? [
            {
              secureUrl: "https://res.cloudinary.com/test/image/upload/live-property-2.webp",
              width: 1200,
              height: 800,
            },
          ]
        : [],
    availability,
    viewingSlots: [],
    updatedAt: `2026-09-0${Math.min(sequence, 9)}T00:00:00.000Z`,
  };
}
