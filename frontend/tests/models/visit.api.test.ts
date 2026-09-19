import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assignVisitAgent,
  confirmVisitDate,
  confirmVisitTime,
  createVisitTimeProposal,
  getAssignableAgents,
  getMyDeals,
  getMyVisits,
  getStaffDeals,
  getStaffVisits,
  getVisitTimeProposals,
  markVisitVisited,
  recordClientBookingIntent,
  recordVisitOutcome,
  requestPropertyVisit,
  respondToVisitTimeProposal,
  updateVisitAvailability,
  withdrawVisit,
} from "../../src/models/api/visit.api";

describe("visit and Deal API transport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses participant and permission-scoped read routes", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: url.includes("assignable-agents")
              ? { agents: [] }
              : url.includes("deals")
                ? { deals: [] }
                : { visits: [] },
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      getMyVisits(),
      getStaffVisits("DATE_CONFIRMED"),
      getAssignableAgents(),
      getMyDeals(),
      getStaffDeals(),
    ]);

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\/visits\/mine$/),
        expect.stringMatching(/\/visits\/staff\?status=DATE_CONFIRMED$/),
        expect.stringMatching(/\/visits\/assignable-agents$/),
        expect.stringMatching(/\/deals\/mine$/),
        expect.stringMatching(/\/deals\/staff$/),
      ]),
    );
  });

  it("sends exact payloads for every canonical visit transition", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify({ data: { visit: { id: "visit-1" }, deal: null } }), { status: 200 }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await requestPropertyVisit("property-1");
    await withdrawVisit("visit-1");
    await updateVisitAvailability({
      visitId: "visit-1",
      timezone: "Asia/Dhaka",
      windows: [
        { startAt: "2026-09-05T10:00:00.000Z", endAt: "2026-09-05T12:00:00.000Z" },
        { startAt: "2026-09-06T10:00:00.000Z", endAt: "2026-09-06T12:00:00.000Z" },
      ],
      expectedRevision: 0,
    });
    await confirmVisitDate({
      visitId: "visit-1",
      scheduledFor: "2026-09-05T10:30:00.000Z",
      expectedAvailabilityRevision: 0,
      reason: "Client and Owner confirmed availability.",
    });
    await assignVisitAgent({
      visitId: "visit-1",
      agentProfileId: "agent-profile-1",
      expectedAssignmentRevision: 0,
      reason: "Assigned within the Agent service area.",
    });
    await markVisitVisited({ visitId: "visit-1", reason: "Agent confirmed the visit occurred." });
    await recordVisitOutcome({
      visitId: "visit-1",
      outcome: "DEAL_SUCCESSFUL",
      reason: "Both participants accepted the recorded terms.",
      agreedRentAmountMinor: 125_000,
    });
    await recordClientBookingIntent("visit-1");

    expectRequest(fetchMock, 1, /\/visits$/, "POST", { propertyId: "property-1" });
    expectRequest(fetchMock, 2, /\/visits\/visit-1\/withdraw$/, "POST", undefined);
    expectRequest(fetchMock, 3, /\/visits\/visit-1\/availability$/, "PATCH", {
      timezone: "Asia/Dhaka",
      windows: [
        { startAt: "2026-09-05T10:00:00.000Z", endAt: "2026-09-05T12:00:00.000Z" },
        { startAt: "2026-09-06T10:00:00.000Z", endAt: "2026-09-06T12:00:00.000Z" },
      ],
      expectedRevision: 0,
    });
    expectRequest(fetchMock, 4, /\/visits\/visit-1\/confirm-date$/, "POST", {
      scheduledFor: "2026-09-05T10:30:00.000Z",
      expectedAvailabilityRevision: 0,
      reason: "Client and Owner confirmed availability.",
    });
    expectRequest(fetchMock, 5, /\/visits\/visit-1\/assign-agent$/, "POST", {
      agentProfileId: "agent-profile-1",
      expectedAssignmentRevision: 0,
      reason: "Assigned within the Agent service area.",
    });
    expectRequest(fetchMock, 6, /\/visits\/visit-1\/mark-visited$/, "POST", {
      reason: "Agent confirmed the visit occurred.",
    });
    expectRequest(fetchMock, 7, /\/visits\/visit-1\/outcome$/, "POST", {
      outcome: "DEAL_SUCCESSFUL",
      reason: "Both participants accepted the recorded terms.",
      agreedRentAmountMinor: 125_000,
    });
    expectRequest(fetchMock, 8, /\/visits\/visit-1\/booking-intent$/, "POST", undefined);
  });

  it("reads and sends alternate-time negotiation requests with exact action-shaped payloads", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ data: { proposals: [] } }), { status: 200 })),
      );
    vi.stubGlobal("fetch", fetchMock);

    await getVisitTimeProposals("visit-1");
    await createVisitTimeProposal({
      visitId: "visit-1",
      startAt: "2026-09-10T08:00:00.000Z",
      endAt: "2026-09-10T08:30:00.000Z",
      timezone: "Asia/Dhaka",
      expectedVisitRevision: 0,
    });
    await respondToVisitTimeProposal({
      visitId: "visit-1",
      proposalId: "proposal-1",
      action: "ACCEPT",
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });
    await respondToVisitTimeProposal({
      visitId: "visit-1",
      proposalId: "proposal-1",
      action: "REJECT",
      reason: "This time does not work.",
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });
    await respondToVisitTimeProposal({
      visitId: "visit-1",
      proposalId: "proposal-1",
      action: "COUNTER",
      reason: "Proposing a later time instead.",
      proposal: { startAt: "2026-09-11T08:00:00.000Z", endAt: "2026-09-11T08:30:00.000Z", timezone: "Asia/Dhaka" },
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });

    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/visits\/visit-1\/proposals$/);
    expectRequest(fetchMock, 2, /\/visits\/visit-1\/proposals$/, "POST", {
      startAt: "2026-09-10T08:00:00.000Z",
      endAt: "2026-09-10T08:30:00.000Z",
      timezone: "Asia/Dhaka",
      expectedVisitRevision: 0,
    });
    expectRequest(fetchMock, 3, /\/visits\/visit-1\/proposals\/proposal-1\/respond$/, "POST", {
      action: "ACCEPT",
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });
    expectRequest(fetchMock, 4, /\/visits\/visit-1\/proposals\/proposal-1\/respond$/, "POST", {
      action: "REJECT",
      reason: "This time does not work.",
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });
    expectRequest(fetchMock, 5, /\/visits\/visit-1\/proposals\/proposal-1\/respond$/, "POST", {
      action: "COUNTER",
      reason: "Proposing a later time instead.",
      proposal: { startAt: "2026-09-11T08:00:00.000Z", endAt: "2026-09-11T08:30:00.000Z", timezone: "Asia/Dhaka" },
      expectedProposalRevision: 0,
      expectedVisitRevision: 0,
    });
  });
});

describe("Client time confirmation transport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts only the chosen time and the revision the Client saw, with no client-authored reason or role", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ data: { visit: { id: "visit-1" } } }), { status: 200 })),
      );
    vi.stubGlobal("fetch", fetchMock);

    await confirmVisitTime({
      visitId: "visit-1",
      scheduledFor: "2026-09-25T10:00:00.000Z",
      expectedAvailabilityRevision: 3,
    });

    expectRequest(fetchMock, 1, /\/visits\/visit-1\/confirm-time$/, "POST", {
      scheduledFor: "2026-09-25T10:00:00.000Z",
      expectedAvailabilityRevision: 3,
    });
  });
});

function expectRequest(fetchMock: ReturnType<typeof vi.fn>, call: number, path: RegExp, method: string, body: unknown) {
  expect(fetchMock).toHaveBeenNthCalledWith(
    call,
    expect.stringMatching(path),
    expect.objectContaining({
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
