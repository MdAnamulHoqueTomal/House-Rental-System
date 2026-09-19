import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { OverviewPage } from "../../src/views/pages/OverviewPage";

const mocks = vi.hoisted(() => ({ dashboard: null as unknown }));
vi.mock("../../src/controllers/dashboard/use-dashboard-controller", () => ({
  useDashboardController: () => mocks.dashboard,
}));
vi.mock("../../src/app/AuthContext", () => ({
  useAuthContext: () => ({ user: { name: "Verified Client", email: "client@example.com" } }),
}));

describe("OverviewPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.dashboard = dashboardController({
      role: "CLIENT",
      metrics: [
        { key: "MY_ACTIVE_VISITS", value: 2 },
        { key: "UNREAD_NOTIFICATIONS", value: 1 },
      ],
      recentNotifications: [],
    });
  });

  it("renders only persisted role metrics with implemented destinations", () => {
    renderPage();

    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Active visits")).toBeInTheDocument();
    expect(screen.getByText("Unread notifications")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Active visits/ })).toHaveAttribute("href", "/my-visits");
    expect(screen.queryByText(/Revenue|Leads|Saved Properties|Searches This Week/)).not.toBeInTheDocument();
    expect(screen.getByText("No verified account activity has been recorded yet.")).toBeInTheDocument();
  });

  it("renders persisted recent activity without inventing timeline entries", () => {
    mocks.dashboard = dashboardController({
      role: "HOUSE_OWNER",
      metrics: [{ key: "MY_ACTIVE_PROPERTIES", value: 1 }],
      recentNotifications: [
        {
          id: "notification-1",
          recipientId: "owner-1",
          type: "VISIT",
          title: "New visit request",
          body: "A verified Client requested a mediated visit.",
          route: "/my-visits",
          readAt: null,
          createdAt: "2026-09-01T10:00:00.000Z",
        },
      ],
    });
    renderPage();

    expect(screen.getByRole("heading", { name: "New visit request" })).toBeInTheDocument();
    expect(screen.getByText("Unread")).toBeInTheDocument();
  });

  it("provides a recoverable error state", () => {
    mocks.dashboard = {
      isLoading: false,
      isError: true,
      isSuccess: false,
      isFetching: false,
      refetch: vi.fn(),
    };
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Dashboard could not be loaded.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <OverviewPage />
    </MemoryRouter>,
  );
}

function dashboardController(data: unknown) {
  return {
    isLoading: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    data,
    refetch: vi.fn(),
  };
}
