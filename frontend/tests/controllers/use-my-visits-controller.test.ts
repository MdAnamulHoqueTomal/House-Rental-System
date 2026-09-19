import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  confirmVisitTime: vi.fn(),
  getMyVisits: vi.fn(),
  recordClientBookingIntent: vi.fn(),
  updateVisitAvailability: vi.fn(),
  withdrawVisit: vi.fn(),
}));

vi.mock("../../src/models/api/visit.api", () => apiMocks);

import { ApiRequestError } from "../../src/models/api/api-client";
import { useMyVisitsController, visitErrorMessage } from "../../src/controllers/visits/use-my-visits-controller";

const apiError = (code: string, message = "Server message.") =>
  new ApiRequestError({ error: { code, message, details: [], requestId: "r1" } }, 409);

function setup() {
  apiMocks.getMyVisits.mockResolvedValue({ visits: [] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, ...renderHook(() => useMyVisitsController(), { wrapper }) };
}

beforeEach(() => vi.clearAllMocks());

describe("visitErrorMessage", () => {
  it("keeps the server's specific reason for an invalid availability window", () => {
    expect(
      visitErrorMessage(apiError("VISIT_AVAILABILITY_INVALID", "Window 2 must start at least 24 hours from now.")),
    ).toBe("Window 2 must start at least 24 hours from now.");
  });

  it("explains the time-confirmation failures a Client can hit", () => {
    expect(visitErrorMessage(apiError("VISIT_OWNER_AVAILABILITY_REQUIRED"))).toMatch(
      /has not shared any available times/,
    );
    expect(visitErrorMessage(apiError("VISIT_TIME_NOT_OFFERED"))).toMatch(/no longer inside the Owner's availability/);
    expect(visitErrorMessage(apiError("VISIT_AVAILABILITY_LOCKED"))).toMatch(/can no longer be changed/);
    expect(visitErrorMessage(apiError("VIEWING_SLOT_SELECTION_LOCKED"))).toMatch(/can no longer be changed/);
  });
});

describe("useMyVisitsController time confirmation", () => {
  const payload = { visitId: "visit-1", scheduledFor: "2026-09-25T10:00:00.000Z", expectedAvailabilityRevision: 2 };

  it("confirms a time, reloads the visits, and records which visit it targeted", async () => {
    apiMocks.confirmVisitTime.mockResolvedValue({ visit: { id: "visit-1" } });
    const { result } = setup();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));

    act(() => result.current.confirmTime.mutate(payload));
    await waitFor(() => expect(result.current.confirmTime.isSuccess).toBe(true));

    expect(apiMocks.confirmVisitTime.mock.calls[0]?.[0]).toEqual(payload);
    expect(result.current.confirmTimeTarget).toBe("visit-1");
    expect(result.current.confirmTimeError).toBeNull();
    await waitFor(() => expect(apiMocks.getMyVisits.mock.calls.length).toBeGreaterThan(1));
  });

  it("surfaces a rejected confirmation and reloads the Owner's latest offer", async () => {
    apiMocks.confirmVisitTime.mockRejectedValue(apiError("VISIT_TIME_NOT_OFFERED"));
    const { result } = setup();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));
    const initialLoads = apiMocks.getMyVisits.mock.calls.length;

    act(() => result.current.confirmTime.mutate(payload));
    await waitFor(() => expect(result.current.confirmTime.isError).toBe(true));

    expect(result.current.confirmTimeError).toMatch(/no longer inside the Owner's availability/);
    expect(result.current.confirmTimeTarget).toBe("visit-1");
    await waitFor(() => expect(apiMocks.getMyVisits.mock.calls.length).toBeGreaterThan(initialLoads));
  });

  it("tracks which visit an availability submission targeted so the outcome renders on that card", async () => {
    apiMocks.updateVisitAvailability.mockResolvedValue({ visit: { id: "visit-2" } });
    const { result } = setup();
    await waitFor(() => expect(result.current.visits.isSuccess).toBe(true));

    act(() =>
      result.current.submitAvailability.mutate({
        visitId: "visit-2",
        timezone: "Asia/Dhaka",
        windows: [],
        expectedRevision: 0,
      }),
    );
    await waitFor(() => expect(result.current.submitAvailability.isSuccess).toBe(true));

    expect(result.current.availabilityTarget).toBe("visit-2");
    expect(result.current.availabilitySaved).toBe(true);
  });
});
