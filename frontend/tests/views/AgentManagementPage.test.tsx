import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AgentManagementPage } from "../../src/views/pages/AgentManagementPage";

const mocks = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/controllers/agents/use-agent-management-controller", () => ({
  useAgentManagementController: () => mocks.value,
}));

describe("AgentManagementPage", () => {
  beforeEach(() => {
    mocks.value = controllerState();
  });
  afterEach(cleanup);

  it("submits all required private fields without accepting employee authority", () => {
    render(<AgentManagementPage />);
    fireEvent.change(screen.getAllByLabelText("Full name")[0]!, { target: { value: "New Agent" } });
    fireEvent.change(screen.getAllByLabelText("Email")[0]!, { target: { value: "new@example.com" } });
    fireEvent.change(screen.getAllByLabelText("Phone")[0]!, { target: { value: "+8801712345678" } });
    fireEvent.change(screen.getAllByLabelText("WhatsApp")[0]!, { target: { value: "+8801812345678" } });
    fireEvent.change(screen.getByLabelText("Operational reason"), { target: { value: "Add field coverage" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Agent" }));

    expect((mocks.value as ReturnType<typeof controllerState>).creation.mutate).toHaveBeenCalledWith(
      {
        displayName: "New Agent",
        email: "new@example.com",
        phone: "+8801712345678",
        whatsappPhone: "+8801812345678",
        reason: "Add field coverage",
      },
      expect.any(Object),
    );
    expect(screen.queryByLabelText(/employee code/i)).not.toBeInTheDocument();
  });

  it("sends the current revision and disables availability for suspended Agents", () => {
    render(<AgentManagementPage />);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "SUSPENDED" } });
    expect(screen.getByLabelText("Available for assignment")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason for change"), { target: { value: "Temporary leave" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Agent profile" }));
    expect((mocks.value as ReturnType<typeof controllerState>).update.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "agent-1", status: "SUSPENDED", available: false, expectedRevision: 4 }),
    );
  });
});

function controllerState() {
  return {
    agents: {
      isPending: false,
      isError: false,
      data: {
        agents: [
          {
            id: "agent-1",
            employeeCode: "AGT-123456789ABC",
            displayName: "Existing Agent",
            email: "existing@example.com",
            phone: "+8801711111111",
            whatsappPhone: "+8801811111111",
            complete: true,
            status: "ACTIVE",
            available: true,
            revision: 4,
            createdAt: "2026-09-01T00:00:00.000Z",
            updatedAt: "2026-09-01T00:00:00.000Z",
          },
        ],
      },
      refetch: vi.fn(),
    },
    creation: { isPending: false, mutate: vi.fn() },
    update: { isPending: false, mutate: vi.fn() },
    feedback: null,
    clearFeedback: vi.fn(),
  };
}
