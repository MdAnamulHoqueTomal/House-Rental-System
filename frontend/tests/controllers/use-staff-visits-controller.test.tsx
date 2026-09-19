import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "../../src/models/api/api-client";

const mocks = vi.hoisted(() => ({
  getStaffVisits: vi.fn(),
  getAssignableAgents: vi.fn(),
  confirmVisitDate: vi.fn(),
  assignVisitAgent: vi.fn(),
  markVisitVisited: vi.fn(),
  recordVisitOutcome: vi.fn(),
}));

vi.mock("../../src/app/AuthContext", () => ({
  useAuthContext: () => ({
    user: { role: "ADMIN", permissions: ["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"] },
  }),
}));
vi.mock("../../src/models/api/visit.api", () => mocks);

import { useStaffVisitsController } from "../../src/controllers/visits/use-staff-visits-controller";

describe("useStaffVisitsController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStaffVisits.mockResolvedValue({ visits: [] });
    mocks.getAssignableAgents.mockResolvedValue({ agents: [] });
    mocks.confirmVisitDate.mockResolvedValue({ visit: { id: "visit-1" } });
    mocks.assignVisitAgent.mockResolvedValue({ visit: { id: "visit-1" } });
    mocks.markVisitVisited.mockResolvedValue({ visit: { id: "visit-1" } });
    mocks.recordVisitOutcome.mockResolvedValue({ visit: { id: "visit-1" }, deal: { id: "deal-1" } });
  });

  it("converts the successful Deal's agreed rent to integer minor units before transport", async () => {
    const { result } = renderController();
    await waitFor(() => expect(mocks.getStaffVisits).toHaveBeenCalled());

    act(() => {
      result.current.openAction("visit-1", "DEAL_SUCCESSFUL");
      result.current.setReason("Both participants accepted the terms.");
      result.current.setAgreedRent("1250.50");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() =>
      expect(mocks.recordVisitOutcome).toHaveBeenCalledWith({
        visitId: "visit-1",
        outcome: "DEAL_SUCCESSFUL",
        reason: "Both participants accepted the terms.",
        agreedRentAmountMinor: 125_050,
      }),
    );
  });

  it("rejects invalid money locally without sending an outcome", async () => {
    const { result } = renderController();
    await waitFor(() => expect(mocks.getStaffVisits).toHaveBeenCalled());

    act(() => {
      result.current.openAction("visit-1", "DEAL_SUCCESSFUL");
      result.current.setReason("Terms recorded.");
      result.current.setAgreedRent("12.345");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() => expect(result.current.validationError).toMatch(/valid positive agreed rent/));
    expect(mocks.recordVisitOutcome).not.toHaveBeenCalled();
  });

  it("requires a future schedule before confirming a visit date", async () => {
    const { result } = renderController();
    await waitFor(() => expect(mocks.getStaffVisits).toHaveBeenCalled());

    act(() => {
      result.current.openAction("visit-1", "CONFIRM_DATE");
      result.current.setReason("Participants agreed.");
      result.current.setScheduledFor("2020-01-01T10:00");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() => expect(result.current.validationError).toMatch(/valid future date/));
    expect(mocks.confirmVisitDate).not.toHaveBeenCalled();
  });

  it("sends the selected candidate instant and current availability revision unchanged", async () => {
    mocks.getStaffVisits.mockResolvedValue({
      visits: [
        {
          id: "visit-1",
          availabilityRevision: 7,
          availabilityCandidates: [{ startAt: "2099-09-05T10:30:00.000Z", endAt: "2099-09-05T11:00:00.000Z" }],
        },
      ],
    });
    const { result } = renderController();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));

    act(() => {
      result.current.openAction("visit-1", "CONFIRM_DATE");
      result.current.setReason("Participants selected this overlap.");
      result.current.setScheduledFor("2099-09-05T10:30:00.000Z");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() =>
      expect(mocks.confirmVisitDate).toHaveBeenCalledWith({
        visitId: "visit-1",
        scheduledFor: "2099-09-05T10:30:00.000Z",
        expectedAvailabilityRevision: 7,
        reason: "Participants selected this overlap.",
      }),
    );
  });

  it("rejects an arbitrary future instant that is not a current candidate", async () => {
    mocks.getStaffVisits.mockResolvedValue({
      visits: [{ id: "visit-1", availabilityRevision: 3, availabilityCandidates: [] }],
    });
    const { result } = renderController();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));

    act(() => {
      result.current.openAction("visit-1", "CONFIRM_DATE");
      result.current.setReason("Attempted manual date.");
      result.current.setScheduledFor("2099-09-05T10:30:00.000Z");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() => expect(result.current.validationError).toMatch(/current mutual availability/));
    expect(mocks.confirmVisitDate).not.toHaveBeenCalled();
  });

  it("explains an Agent eligibility conflict with a safe next step", async () => {
    mocks.getStaffVisits.mockResolvedValue({
      visits: [{ id: "visit-1", status: "DATE_CONFIRMED", assignmentRevision: 0 }],
    });
    mocks.assignVisitAgent.mockRejectedValue(
      new ApiRequestError(
        {
          error: {
            code: "AGENT_NOT_ASSIGNABLE",
            details: [],
            message: "The selected Agent is not available for assignment.",
            requestId: "test",
          },
        },
        409,
      ),
    );
    const { result } = renderController();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));

    act(() => {
      result.current.openAction("visit-1", "ASSIGN_AGENT");
      result.current.setReason("Assign a field Agent for the confirmed visit.");
      result.current.setAgentProfileId("agent-1");
    });
    act(() => result.current.transition.mutate());

    await waitFor(() => expect(result.current.validationError).toMatch(/no longer active or eligible/i));
  });
});

function renderController() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useStaffVisitsController(), { wrapper });
}
