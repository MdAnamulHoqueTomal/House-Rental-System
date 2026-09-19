import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { NotificationsPage } from "../../src/views/pages/NotificationsPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/controllers/notifications/use-notifications-controller", () => ({
  useNotificationsController: () => controllerMock.value,
}));

describe("NotificationsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = notificationsController([]);
  });

  it("shows a truthful empty state", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "No notifications yet." })).toBeInTheDocument();
    expect(screen.getByText("0 unread notifications")).toBeInTheDocument();
  });

  it("renders unread activity, its safe route, and requests mark-read", async () => {
    const controller = notificationsController([
      {
        id: "notification-1",
        recipientId: "user-1",
        type: "VISIT",
        title: "Visit date confirmed",
        body: "Staff confirmed the visit schedule.",
        route: "/my-visits",
        readAt: null,
        createdAt: "2026-09-01T10:30:00.000Z",
      },
    ]);
    controllerMock.value = controller;
    renderPage();

    expect(screen.getByText("1 unread notification")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View" })).toHaveAttribute("href", "/my-visits");
    await userEvent.click(screen.getByRole("button", { name: "Mark Visit date confirmed as read" }));
    expect(controller.readNotification.mutate).toHaveBeenCalledWith("notification-1");
  });

  it("does not offer another mutation for an already-read notification", () => {
    controllerMock.value = notificationsController([
      {
        id: "notification-2",
        recipientId: "user-1",
        type: "DEAL",
        title: "Deal created",
        body: "Payment is pending.",
        route: "/my-deals",
        readAt: "2026-09-01T10:31:00.000Z",
        createdAt: "2026-09-01T10:30:00.000Z",
      },
    ]);
    renderPage();

    expect(screen.queryByRole("button", { name: /Mark Deal created as read/ })).not.toBeInTheDocument();
    expect(screen.getByText("Read")).toBeInTheDocument();
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <NotificationsPage />
    </MemoryRouter>,
  );
}

function notificationsController(notifications: unknown[]) {
  return {
    notifications: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      isFetching: false,
      data: {
        notifications,
        unreadCount: notifications.filter((item) => !(item as { readAt?: string }).readAt).length,
      },
      refetch: vi.fn(),
    },
    readNotification: {
      isPending: false,
      isError: false,
      variables: undefined,
      mutate: vi.fn(),
    },
  };
}
