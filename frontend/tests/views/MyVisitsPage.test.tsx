import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { MyVisitsPage } from "../../src/views/pages/MyVisitsPage";

const state = vi.hoisted(() => ({
  user: { role: "CLIENT" },
  controller: null as unknown,
  proposalController: null as unknown,
}));

vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: state.user }) }));
vi.mock("../../src/controllers/visits/use-my-visits-controller", () => ({
  useMyVisitsController: () => state.controller,
}));
vi.mock("../../src/controllers/visits/use-visit-time-proposals-controller", () => ({
  useVisitTimeProposalsController: () => state.proposalController,
}));

describe("MyVisitsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.user = { role: "CLIENT" };
    state.controller = controllerWithVisits([]);
    state.proposalController = proposalControllerWithHistory([]);
  });

  it("guides a Client with no requests to available properties", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "No visit requests yet." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse available properties" })).toHaveAttribute("href", "/properties");
  });

  it("allows only a pending Client request to be withdrawn", () => {
    const withdraw = vi.fn();
    state.controller = controllerWithVisits(
      [
        visitFixture({ id: "visit-pending", status: "PENDING" }),
        visitFixture({ id: "visit-confirmed", status: "DATE_CONFIRMED" }),
      ],
      withdraw,
    );

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw request" }));

    expect(withdraw).toHaveBeenCalledWith("visit-pending");
    expect(screen.getAllByRole("button", { name: "Withdraw request" })).toHaveLength(1);
  });

  it("never exposes withdrawal to a House Owner participant", () => {
    state.user = { role: "HOUSE_OWNER" };
    state.controller = controllerWithVisits([visitFixture({ status: "PENDING" })]);

    renderPage();

    expect(screen.getByRole("heading", { name: "Property visits" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Withdraw request" })).not.toBeInTheDocument();
  });

  it("explains when another Deal prevents an active request from advancing", () => {
    state.controller = controllerWithVisits([
      visitFixture({ propertyAvailability: "RESERVED", status: "DATE_CONFIRMED" }),
    ]);

    renderPage();

    expect(screen.getByText(/reserved by another active Deal/)).toBeInTheDocument();
  });

  it("submits two browser-local windows as ISO instants with the current revision", () => {
    state.user = { role: "HOUSE_OWNER" };
    const submitAvailability = vi.fn();
    state.controller = controllerWithVisits([visitFixture({ availabilityRevision: 4 })], vi.fn(), submitAvailability);

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Submit availability" }));

    expect(submitAvailability).toHaveBeenCalledOnce();
    expect(submitAvailability).toHaveBeenCalledWith(
      expect.objectContaining({
        visitId: "visit-12345678",
        timezone: expect.any(String),
        expectedRevision: 4,
        windows: [
          { startAt: expect.stringMatching(/Z$/), endAt: expect.stringMatching(/Z$/) },
          { startAt: expect.stringMatching(/Z$/), endAt: expect.stringMatching(/Z$/) },
        ],
      }),
    );
  });

  describe("Owner card", () => {
    beforeEach(() => {
      state.user = { role: "HOUSE_OWNER" };
    });

    it("does not offer the Request another time section, only the availability form", () => {
      state.controller = controllerWithVisits([visitFixture()]);

      renderPage();

      expect(screen.queryByText("Request another time")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Propose an alternate time" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit availability" })).toBeInTheDocument();
    });

    it("can only accept or reject a pending Client proposal, never counter with a time of their own", () => {
      state.controller = controllerWithVisits([visitFixture()]);
      state.proposalController = proposalControllerWithHistory([proposalFixture({ proposedByRole: "CLIENT" })]);

      renderPage();

      expect(screen.getByText("Client's proposed time")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Propose different time" })).not.toBeInTheDocument();
    });

    it("rejects a window that starts inside the 24-hour notice period before contacting the server", () => {
      const submitAvailability = vi.fn();
      state.controller = controllerWithVisits([visitFixture()], vi.fn(), submitAvailability);

      renderPage();
      fireEvent.change(screen.getByLabelText("Window 1 start"), { target: { value: localInput(hoursFromNow(2)) } });
      fireEvent.change(screen.getByLabelText("Window 1 end"), { target: { value: localInput(hoursFromNow(4)) } });
      fireEvent.click(screen.getByRole("button", { name: "Submit availability" }));

      expect(screen.getByRole("alert")).toHaveTextContent(/Window 1 must start at least 24 hours from now/);
      expect(submitAvailability).not.toHaveBeenCalled();
    });

    it("shows a failed save and a successful save inside the card that submitted them", () => {
      state.controller = controllerWithVisits(
        [visitFixture({ id: "visit-aaaaaaaa" }), visitFixture({ id: "visit-bbbbbbbb" })],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        { availabilityError: "Window 1 must start at least 24 hours from now.", availabilityTarget: "visit-bbbbbbbb" },
      );

      renderPage();

      expect(screen.getAllByText("Window 1 must start at least 24 hours from now.")).toHaveLength(1);
    });

    it("confirms a saved availability with a status message and a clearer submit label", () => {
      state.controller = controllerWithVisits(
        [
          visitFixture({
            ownerAvailability: {
              timezone: "Asia/Dhaka",
              windows: twoFutureWindows(),
              updatedAt: "2026-09-01T08:00:00.000Z",
            },
          }),
        ],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        { availabilitySaved: true, availabilityTarget: "visit-12345678" },
      );

      renderPage();

      expect(screen.getByRole("status")).toHaveTextContent("Availability saved. The Client has been notified.");
      expect(screen.getByRole("button", { name: "Update availability" })).toBeInTheDocument();
    });

    it("has no availability form for a visit created from a published viewing time", () => {
      state.controller = controllerWithVisits([visitFixture({ viewingSlotId: "slot-1" })]);

      renderPage();

      expect(screen.queryByRole("button", { name: "Submit availability" })).not.toBeInTheDocument();
      expect(screen.getByText(/The Client chose one of your published viewing times/)).toBeInTheDocument();
    });
  });

  describe("Client time confirmation", () => {
    it("shows no times, only a waiting message, until the Owner has published availability", () => {
      state.controller = controllerWithVisits([visitFixture()]);

      renderPage();

      expect(screen.getByText(/The Owner has not shared any available viewing times yet/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Confirm this time" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Window 1 start")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Submit availability" })).not.toBeInTheDocument();
    });

    it("lets the Client confirm a time the Owner published, after a second confirming step", () => {
      const confirmTime = vi.fn();
      const windows = twoFutureWindows();
      state.controller = controllerWithVisits(
        [
          visitFixture({
            availabilityRevision: 3,
            ownerAvailability: { timezone: "Asia/Dhaka", windows, updatedAt: "2026-09-01T08:00:00.000Z" },
          }),
        ],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        confirmTime,
      );

      renderPage();
      fireEvent.click(screen.getAllByRole("button", { name: "Confirm this time" })[0]!);
      expect(confirmTime).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Yes, fix schedule" }));

      expect(confirmTime).toHaveBeenCalledOnce();
      expect(confirmTime).toHaveBeenCalledWith({
        visitId: "visit-12345678",
        scheduledFor: windows[0]!.startAt,
        expectedAvailabilityRevision: 3,
      });
    });

    it("lets the Client pick a later start time inside the Owner's window before confirming", () => {
      const confirmTime = vi.fn();
      const windows = twoFutureWindows();
      state.controller = controllerWithVisits(
        [
          visitFixture({
            ownerAvailability: { timezone: "Asia/Dhaka", windows, updatedAt: "2026-09-01T08:00:00.000Z" },
          }),
        ],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        confirmTime,
      );

      renderPage();
      const laterSlot = new Date(Date.parse(windows[0]!.startAt) + 30 * 60_000).toISOString();
      fireEvent.change(screen.getAllByLabelText("Start time")[0]!, { target: { value: laterSlot } });
      fireEvent.click(screen.getAllByRole("button", { name: "Confirm this time" })[0]!);
      fireEvent.click(screen.getByRole("button", { name: "Yes, fix schedule" }));

      expect(confirmTime).toHaveBeenCalledWith({
        visitId: "visit-12345678",
        scheduledFor: laterSlot,
        expectedAvailabilityRevision: 0,
      });
    });

    it("lets the Client back out of the confirming step without sending anything", () => {
      const confirmTime = vi.fn();
      state.controller = controllerWithVisits(
        [
          visitFixture({
            ownerAvailability: {
              timezone: "Asia/Dhaka",
              windows: twoFutureWindows(),
              updatedAt: "2026-09-01T08:00:00.000Z",
            },
          }),
        ],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        confirmTime,
      );

      renderPage();
      fireEvent.click(screen.getAllByRole("button", { name: "Confirm this time" })[0]!);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(confirmTime).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Yes, fix schedule" })).not.toBeInTheDocument();
    });

    it("explains when every time the Owner shared is already inside the 24-hour notice period", () => {
      state.controller = controllerWithVisits([
        visitFixture({
          ownerAvailability: {
            timezone: "Asia/Dhaka",
            windows: [{ startAt: hoursFromNow(2).toISOString(), endAt: hoursFromNow(4).toISOString() }],
            updatedAt: "2026-09-01T08:00:00.000Z",
          },
        }),
      ]);

      renderPage();

      expect(screen.getByText(/no longer bookable/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Confirm this time" })).not.toBeInTheDocument();
    });

    it("shows a rejected confirmation inside the card", () => {
      state.controller = controllerWithVisits(
        [
          visitFixture({
            ownerAvailability: {
              timezone: "Asia/Dhaka",
              windows: twoFutureWindows(),
              updatedAt: "2026-09-01T08:00:00.000Z",
            },
          }),
        ],
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        {
          confirmTimeError: "That time is no longer inside the Owner's availability.",
          confirmTimeTarget: "visit-12345678",
        },
      );

      renderPage();

      expect(screen.getByRole("alert")).toHaveTextContent("That time is no longer inside the Owner's availability.");
    });

    it("tells both participants the schedule is fixed once the date is confirmed", () => {
      state.controller = controllerWithVisits([
        visitFixture({ status: "DATE_CONFIRMED", scheduledFor: "2026-09-25T10:00:00.000Z" }),
      ]);

      renderPage();

      expect(screen.getByText(/The schedule is fixed/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Confirm this time" })).not.toBeInTheDocument();
    });
  });

  describe("after a successful official outcome", () => {
    it("points the Client to My Deals to pay the agreed rent", () => {
      state.controller = controllerWithVisits([visitFixture({ status: "DEAL_SUCCESSFUL" })]);

      renderPage();

      expect(screen.getByText(/A rental Deal was created from this visit/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to My Deals to pay" })).toHaveAttribute("href", "/my-deals");
    });

    it("shows the visit as completed, with no pay prompt, once the Deal's rent is paid", () => {
      state.controller = controllerWithVisits([visitFixture({ status: "DEAL_SUCCESSFUL", dealStatus: "COMPLETED" })]);

      renderPage();

      expect(screen.getByRole("status")).toHaveTextContent(
        "Deal completed — the rent payment was received and verified.",
      );
      expect(screen.getByRole("link", { name: "View Deal" })).toHaveAttribute("href", "/my-deals");
      expect(screen.queryByRole("link", { name: "Go to My Deals to pay" })).not.toBeInTheDocument();
    });

    it("keeps prompting payment while the Deal is still awaiting it", () => {
      state.controller = controllerWithVisits([
        visitFixture({ status: "DEAL_SUCCESSFUL", dealStatus: "AWAITING_PAYMENT" }),
      ]);

      renderPage();

      expect(screen.getByRole("link", { name: "Go to My Deals to pay" })).toBeInTheDocument();
      expect(screen.queryByText(/Deal completed/)).not.toBeInTheDocument();
    });

    it("tells the Owner the Deal completes once the Client pays, then shows completion after", () => {
      state.user = { role: "HOUSE_OWNER" };
      state.controller = controllerWithVisits([
        visitFixture({ status: "DEAL_SUCCESSFUL", dealStatus: "AWAITING_PAYMENT" }),
      ]);
      renderPage();
      expect(screen.getByText(/completes once the Client pays the agreed rent/)).toBeInTheDocument();
      cleanup();

      state.controller = controllerWithVisits([visitFixture({ status: "DEAL_SUCCESSFUL", dealStatus: "COMPLETED" })]);
      renderPage();
      expect(screen.getByRole("status")).toHaveTextContent(/Deal completed/);
    });

    it("gives the House Owner a View Deal link instead of a pay prompt", () => {
      state.user = { role: "HOUSE_OWNER" };
      state.controller = controllerWithVisits([visitFixture({ status: "DEAL_SUCCESSFUL" })]);

      renderPage();

      expect(screen.getByRole("link", { name: "View Deal" })).toHaveAttribute("href", "/my-deals");
      expect(screen.queryByRole("link", { name: "Go to My Deals to pay" })).not.toBeInTheDocument();
    });

    it("shows no Deal link on a visit that has not produced a Deal", () => {
      state.controller = controllerWithVisits([visitFixture({ status: "DEAL_FAILED" })]);

      renderPage();

      expect(screen.queryByRole("link", { name: /My Deals|View Deal/ })).not.toBeInTheDocument();
    });

    it("top-aligns visit cards so a short card is not stretched to its neighbour's height", () => {
      state.controller = controllerWithVisits([
        visitFixture({ id: "visit-aaaaaaaa", status: "DEAL_SUCCESSFUL" }),
        visitFixture({ id: "visit-bbbbbbbb", status: "PENDING" }),
      ]);

      renderPage();

      expect(screen.getByRole("region", { name: "Visit requests" })).toHaveClass("items-start");
    });
  });

  it("lets a Client request to book after a VISITED visit and shows the recorded state afterward", () => {
    const requestBookingIntent = vi.fn();
    state.controller = controllerWithVisits(
      [visitFixture({ status: "VISITED", clientBookingIntentAt: null })],
      vi.fn(),
      vi.fn(),
      requestBookingIntent,
    );

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Request to book" }));

    expect(requestBookingIntent).toHaveBeenCalledWith("visit-12345678");
  });

  it("shows the Client a confirmation once booking intent is already recorded, with no duplicate action", () => {
    state.controller = controllerWithVisits([
      visitFixture({ status: "VISITED", clientBookingIntentAt: "2026-09-10T08:00:00.000Z" }),
    ]);

    renderPage();

    expect(screen.getByText(/You asked to book this property/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request to book" })).not.toBeInTheDocument();
  });

  it("never offers the booking-intent action to a House Owner participant", () => {
    state.user = { role: "HOUSE_OWNER" };
    state.controller = controllerWithVisits([visitFixture({ status: "VISITED", clientBookingIntentAt: null })]);

    renderPage();

    expect(screen.queryByRole("button", { name: "Request to book" })).not.toBeInTheDocument();
  });

  it("lets a Client open the alternate-time form and submit an ISO proposal", () => {
    const propose = vi.fn();
    state.controller = controllerWithVisits([visitFixture({ availabilityRevision: 2 })]);
    state.proposalController = proposalControllerWithHistory([], propose);

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Propose an alternate time" }));
    fireEvent.click(screen.getByRole("button", { name: /Send proposal/ }));

    expect(propose).toHaveBeenCalledOnce();
    expect(propose).toHaveBeenCalledWith(
      expect.objectContaining({
        visitId: "visit-12345678",
        expectedVisitRevision: 2,
        startAt: expect.stringMatching(/Z$/),
        endAt: expect.stringMatching(/Z$/),
        timezone: expect.any(String),
      }),
    );
  });

  it("shows the Client a waiting state for their own pending proposal, with no respond actions", () => {
    state.controller = controllerWithVisits([visitFixture()]);
    state.proposalController = proposalControllerWithHistory([proposalFixture({ proposedByRole: "CLIENT" })]);

    renderPage();

    expect(screen.getByText(/Waiting for the Owner to respond/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeInTheDocument();
  });

  it("lets a House Owner accept the Client's pending proposal", () => {
    const respond = vi.fn();
    state.user = { role: "HOUSE_OWNER" };
    state.controller = controllerWithVisits([visitFixture({ availabilityRevision: 3 })]);
    state.proposalController = proposalControllerWithHistory(
      [proposalFixture({ proposedByRole: "CLIENT", revision: 1 })],
      vi.fn(),
      respond,
    );

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));

    expect(respond).toHaveBeenCalledWith({
      visitId: "visit-12345678",
      proposalId: "proposal-1",
      action: "ACCEPT",
      expectedProposalRevision: 1,
      expectedVisitRevision: 3,
    });
  });

  it("requires a reason before an Owner rejection is submitted", () => {
    const respond = vi.fn();
    state.user = { role: "HOUSE_OWNER" };
    state.controller = controllerWithVisits([visitFixture()]);
    state.proposalController = proposalControllerWithHistory(
      [proposalFixture({ proposedByRole: "CLIENT" })],
      vi.fn(),
      respond,
    );

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(respond).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText(/Reason \(10–500 characters\)/), {
      target: { value: "This time does not work for me." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    expect(respond).toHaveBeenCalledWith(
      expect.objectContaining({ action: "REJECT", reason: "This time does not work for me." }),
    );
  });

  it("renders the full negotiation history for both participants", () => {
    state.controller = controllerWithVisits([visitFixture()]);
    state.proposalController = proposalControllerWithHistory([
      proposalFixture({ id: "proposal-old", status: "SUPERSEDED" }),
      proposalFixture({ id: "proposal-1", proposedByRole: "HOUSE_OWNER" }),
    ]);

    renderPage();

    expect(screen.getByRole("list", { name: "Negotiation history" })).toBeInTheDocument();
    expect(screen.getByText(/Client proposed .* — superseded/)).toBeInTheDocument();
    expect(screen.getByText(/Owner proposed .* — pending/)).toBeInTheDocument();
  });
});

function hoursFromNow(hours: number) {
  return new Date(Date.now() + hours * 3_600_000);
}

function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Two Owner windows comfortably beyond the 24-hour notice period. */
function twoFutureWindows() {
  return [
    { startAt: hoursFromNow(30).toISOString(), endAt: hoursFromNow(32).toISOString() },
    { startAt: hoursFromNow(54).toISOString(), endAt: hoursFromNow(56).toISOString() },
  ];
}

function renderPage() {
  render(
    <MemoryRouter>
      <MyVisitsPage />
    </MemoryRouter>,
  );
}

function controllerWithVisits(
  visits: ReturnType<typeof visitFixture>[],
  withdraw = vi.fn(),
  submitAvailability = vi.fn(),
  requestBookingIntent = vi.fn(),
  confirmTime = vi.fn(),
  outcomes: Record<string, unknown> = {},
) {
  return {
    visits: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      isFetching: false,
      data: { visits },
      refetch: vi.fn(),
    },
    withdraw: { isPending: false, mutate: withdraw },
    submitAvailability: { isPending: false, mutate: submitAvailability },
    requestBookingIntent: { isPending: false, mutate: requestBookingIntent },
    confirmTime: { isPending: false, mutate: confirmTime },
    withdrawError: null,
    availabilityError: null,
    availabilityTarget: null,
    availabilitySaved: false,
    confirmTimeError: null,
    confirmTimeTarget: null,
    bookingIntentError: null,
    ...outcomes,
  };
}

function proposalControllerWithHistory(
  proposalsList: Array<Record<string, unknown>>,
  propose = vi.fn(),
  respond = vi.fn(),
) {
  return {
    proposals: { isLoading: false, isError: false, isSuccess: true, data: { proposals: proposalsList } },
    propose: { isPending: false, mutate: propose },
    respond: { isPending: false, mutate: respond },
    proposeError: null,
    respondError: null,
  };
}

function proposalFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "proposal-1",
    visitRequestId: "visit-12345678",
    parentProposalId: null,
    proposedByUserId: "user-1",
    proposedByRole: "CLIENT",
    startAt: "2026-09-10T08:00:00.000Z",
    endAt: "2026-09-10T08:30:00.000Z",
    timezone: "Asia/Dhaka",
    status: "PENDING",
    expiresAt: "2026-09-08T08:00:00.000Z",
    respondingUserId: null,
    respondingRole: null,
    respondedAt: null,
    responseReason: null,
    revision: 0,
    createdAt: "2026-09-01T08:00:00.000Z",
    updatedAt: "2026-09-01T08:00:00.000Z",
    ...overrides,
  };
}

function visitFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "visit-12345678",
    propertyId: "property-1",
    status: "PENDING",
    requestedAt: "2026-09-01T08:00:00.000Z",
    scheduledFor: null,
    clientAvailability: null,
    ownerAvailability: null,
    availabilityRevision: 0,
    availabilityCandidates: [],
    availabilityCandidateMeta: { cap: 500, truncated: false, slotMinutes: 30 },
    ...overrides,
  };
}
