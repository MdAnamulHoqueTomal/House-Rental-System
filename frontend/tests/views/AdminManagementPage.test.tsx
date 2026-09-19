import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminManagementPage } from "../../src/views/pages/AdminManagementPage";

const mocks = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/controllers/admin/use-admin-management-controller", () => ({
  useAdminManagementController: () => mocks.value,
}));

describe("AdminManagementPage", () => {
  beforeEach(() => {
    mocks.value = controllerState();
  });
  afterEach(cleanup);

  it("keeps permission changes disabled until an audit reason is entered", () => {
    render(<AdminManagementPage />);
    const permission = screen.getByRole("checkbox", { name: "USER VERIFICATION" });
    expect(permission).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Reason for the next permission/i), {
      target: { value: "Assign identity review duty" },
    });
    expect(permission).toBeEnabled();
    fireEvent.click(permission);
    expect((mocks.value as ReturnType<typeof controllerState>).setPermission).toHaveBeenCalledWith({
      adminId: "admin-1",
      permission: "USER_VERIFICATION",
      action: "grant",
      reason: "Assign identity review duty",
    });
  });

  it("states that invitations start without default permissions", () => {
    render(<AdminManagementPage />);
    expect(screen.getByText(/Invite Admins with no default permissions/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send one-time invitation" })).toBeInTheDocument();
  });
});

function controllerState() {
  return {
    admins: {
      isPending: false,
      isError: false,
      data: {
        admins: [
          {
            id: "admin-1",
            email: "admin@example.com",
            name: "Scoped Admin",
            status: "ACTIVE",
            permissions: [],
            invitationPending: false,
            invitationExpiresAt: null,
            createdAt: "2026-09-01T00:00:00.000Z",
            updatedAt: "2026-09-01T00:00:00.000Z",
          },
        ],
      },
      refetch: vi.fn(),
    },
    invitation: { isPending: false },
    permission: { isPending: false },
    deactivation: { isPending: false },
    actionError: null,
    successMessage: null,
    clearFeedback: vi.fn(),
    invite: vi.fn(),
    setPermission: vi.fn(),
    deactivate: vi.fn(),
  };
}
