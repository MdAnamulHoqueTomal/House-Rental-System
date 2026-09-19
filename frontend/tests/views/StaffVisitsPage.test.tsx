import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { StaffVisitsPage } from "../../src/views/pages/StaffVisitsPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/controllers/visits/use-staff-visits-controller", () => ({
  useStaffVisitsController: () => controllerMock.value,
}));

describe("StaffVisitsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = staffController();
  });

  it("shows only the transition granted to the current Admin", () => {
    controllerMock.value = staffController({
      user: { role: "ADMIN", permissions: ["VISIT_COORDINATION"] },
      visits: [visitFixture({ status: "PENDING" }), visitFixture({ id: "visit-date", status: "DATE_CONFIRMED" })],
    });

    renderPage();

    expect(screen.getByRole("button", { name: "Confirm date" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign Agent" })).not.toBeInTheDocument();
    expect(screen.getByText("Another staff capability is required for the next action.")).toBeInTheDocument();
  });

  it("opens the authorized transition panel without mutating immediately", () => {
    const openAction = vi.fn();
    controllerMock.value = staffController({ openAction });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Confirm date" }));

    expect(openAction).toHaveBeenCalledWith("visit-pending", "CONFIRM_DATE");
  });

  it("renders the safe assignable Agent projection for assignment", () => {
    controllerMock.value = staffController({
      user: { role: "ADMIN", permissions: ["AGENT_ASSIGNMENT"] },
      action: "ASSIGN_AGENT",
      selectedVisitId: "visit-date",
      visits: [visitFixture({ id: "visit-date", status: "DATE_CONFIRMED" })],
      agents: [{ id: "agent-profile-1", displayName: "Field Agent", employeeCode: "AG-001" }],
    });

    renderPage();

    expect(screen.getByRole("option", { name: "Field Agent · AG-001" })).toBeInTheDocument();
    expect(screen.queryByText(/phone|email/i)).not.toBeInTheDocument();
  });

  it("does not offer stale transitions after another Deal reserves the property", () => {
    controllerMock.value = staffController({
      visits: [visitFixture({ propertyAvailability: "RESERVED", status: "PENDING" })],
    });

    renderPage();

    expect(screen.queryByRole("button", { name: "Confirm date" })).not.toBeInTheDocument();
    expect(screen.getByText("Property reserved by another Deal. This request cannot advance.")).toBeInTheDocument();
  });

  it("does not offer confirmation until both submissions produce a mutual slot", () => {
    controllerMock.value = staffController({
      visits: [visitFixture({ availabilityCandidates: [] })],
    });

    renderPage();

    expect(screen.queryByRole("button", { name: "Confirm date" })).not.toBeInTheDocument();
    expect(screen.getByText(/submitted windows do not overlap/)).toBeInTheDocument();
  });

  it("selects an exact candidate instant without converting it through datetime-local", () => {
    const setScheduledFor = vi.fn();
    controllerMock.value = staffController({
      action: "CONFIRM_DATE",
      selectedVisitId: "visit-pending",
      setScheduledFor,
    });

    renderPage();
    fireEvent.click(screen.getByRole("button", { pressed: false }));

    expect(setScheduledFor).toHaveBeenCalledWith("2099-09-05T10:30:00.000Z");
    expect(screen.queryByLabelText(/enter a date manually/i)).not.toBeInTheDocument();
  });

  it("surfaces the Client's non-authoritative booking intent on a VISITED visit", () => {
    controllerMock.value = staffController({
      user: { role: "ADMIN", permissions: ["DEAL_FINALIZATION"] },
      visits: [
        visitFixture({ id: "visit-visited", status: "VISITED", clientBookingIntentAt: "2026-09-10T08:00:00.000Z" }),
      ],
    });

    renderPage();

    expect(screen.getByText("Client requested to book this property.")).toBeInTheDocument();
  });

  it("does not claim booking intent when the Client has not recorded any", () => {
    controllerMock.value = staffController({
      user: { role: "ADMIN", permissions: ["DEAL_FINALIZATION"] },
      visits: [visitFixture({ id: "visit-visited", status: "VISITED", clientBookingIntentAt: null })],
    });

    renderPage();

    expect(screen.queryByText("Client requested to book this property.")).not.toBeInTheDocument();
  });

  it("shows a failed assignment beside the visit that initiated it", () => {
    controllerMock.value = staffController({
      action: "ASSIGN_AGENT",
      selectedVisitId: "visit-date",
      validationError:
        "This Agent is no longer active or eligible for assignment. Refresh the Agent list and choose another Agent.",
      visits: [visitFixture({ id: "visit-date", status: "DATE_CONFIRMED" })],
    });

    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Assign field Agent was not completed.");
    expect(screen.getByRole("alert")).toHaveTextContent(/choose another Agent/i);
  });
});

describe("Create successful Deal card", () => {
  afterEach(cleanup);

  it("asks only for the agreed rent and explains that it is paid in full", () => {
    controllerMock.value = staffController({
      user: { role: "ADMIN", permissions: ["DEAL_FINALIZATION"] },
      action: "DEAL_SUCCESSFUL",
      selectedVisitId: "visit-visited",
      visits: [visitFixture({ id: "visit-visited", status: "VISITED" })],
    });

    renderPage();

    expect(screen.getByLabelText("Agreed rent (BDT)", { exact: false })).toBeInTheDocument();
    expect(screen.queryByLabelText(/advance/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(2); // agreed rent + audit reason only
    expect(screen.getByText(/The Client pays this full amount in one payment/)).toBeInTheDocument();
    expect(screen.getByLabelText("Agreed rent (BDT)", { exact: false })).toHaveAccessibleDescription(
      /completes when the payment is verified/,
    );
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <StaffVisitsPage />
    </MemoryRouter>,
  );
}

function staffController(overrides: Record<string, unknown> = {}) {
  const visits = (overrides.visits as unknown[] | undefined) ?? [visitFixture()];
  const agents = (overrides.agents as unknown[] | undefined) ?? [];
  const stateOverrides = Object.fromEntries(
    Object.entries(overrides).filter(([key]) => key !== "visits" && key !== "agents"),
  );
  return {
    user: { role: "ADMIN", permissions: ["VISIT_COORDINATION"] },
    visits: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      isFetching: false,
      data: { visits },
      refetch: vi.fn(),
    },
    agents: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: { agents },
    },
    status: undefined,
    setStatus: vi.fn(),
    selectedVisitId: null,
    action: null,
    reason: "",
    setReason: vi.fn(),
    scheduledFor: "",
    setScheduledFor: vi.fn(),
    agentProfileId: "",
    setAgentProfileId: vi.fn(),
    agreedRent: "",
    setAgreedRent: vi.fn(),
    validationError: null,
    transition: { isPending: false, mutate: vi.fn() },
    openAction: vi.fn(),
    closeAction: vi.fn(),
    ...stateOverrides,
  };
}

function visitFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "visit-pending",
    propertyId: "property-1",
    status: "PENDING",
    requestedAt: "2026-09-01T08:00:00.000Z",
    scheduledFor: null,
    clientAvailability: {
      timezone: "Asia/Dhaka",
      windows: [{ startAt: "2099-09-05T10:00:00.000Z", endAt: "2099-09-05T12:00:00.000Z" }],
      updatedAt: "2026-09-01T08:05:00.000Z",
    },
    ownerAvailability: {
      timezone: "Asia/Dhaka",
      windows: [{ startAt: "2099-09-05T10:30:00.000Z", endAt: "2099-09-05T12:30:00.000Z" }],
      updatedAt: "2026-09-01T08:06:00.000Z",
    },
    availabilityRevision: 0,
    availabilityCandidates: [{ startAt: "2099-09-05T10:30:00.000Z", endAt: "2099-09-05T11:00:00.000Z" }],
    availabilityCandidateMeta: { cap: 500, truncated: false, slotMinutes: 30 },
    ...overrides,
  };
}
