import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { MyDealsPage } from "../../src/views/pages/MyDealsPage";

const state = vi.hoisted(() => ({
  user: { role: "CLIENT" },
  dealsController: null as unknown,
  checkoutController: null as unknown,
  verifyMutate: null as unknown as ReturnType<typeof vi.fn>,
  verifyMessage: null as string | null,
}));

vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: state.user }) }));
vi.mock("../../src/controllers/deals/use-my-deals-controller", () => ({
  useMyDealsController: () => state.dealsController,
}));
vi.mock("../../src/controllers/deals/use-checkout-controller", () => ({
  useCheckoutController: () => state.checkoutController,
}));

vi.mock("../../src/controllers/deals/use-verify-payment-controller", () => ({
  useVerifyPaymentController: () => ({
    verify: { mutate: state.verifyMutate, isPending: false, variables: "deal-12345678" },
    verifyMessage: state.verifyMessage,
  }),
}));

describe("MyDealsPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.user = { role: "CLIENT" };
    state.dealsController = dealsController([]);
    state.checkoutController = checkoutController();
    state.verifyMutate = vi.fn();
    state.verifyMessage = null;
  });

  it("explains why no Deal exists before a successful official outcome", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "No successful rental Deals yet." })).toBeInTheDocument();
    expect(screen.getByText(/only after an authorized staff member verifies a successful visit/)).toBeInTheDocument();
  });

  it("renders snapshotted BDT terms, the commission disclosure, and links to the property", () => {
    state.dealsController = dealsController([dealFixture()]);

    renderPage();

    expect(screen.getByText((content) => content.replaceAll(/\s/g, " ") === "BDT 2,500.00")).toBeInTheDocument();
    expect(screen.getByText((content) => content.replaceAll(/\s/g, " ") === "BDT 250.00")).toBeInTheDocument();
    expect(screen.getByText((content) => content.replaceAll(/\s/g, " ") === "BDT 2,250.00")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Deal property" })).toHaveAttribute("href", "/properties/property-1");
  });

  it("lets the Client start checkout with the Deal's current revision and a fresh idempotency key", () => {
    const mutate = vi.fn();
    state.dealsController = dealsController([dealFixture({ revision: 3 })]);
    state.checkoutController = checkoutController(mutate);

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Pay rent" }));

    expect(mutate).toHaveBeenCalledOnce();
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ dealId: "deal-12345678", expectedDealRevision: 3 }));
    expect(mutate.mock.calls[0]![0].idempotencyKey).toEqual(expect.any(String));
  });

  it("never offers the House Owner a way to pay the Client's rent", () => {
    state.user = { role: "HOUSE_OWNER" };
    state.dealsController = dealsController([dealFixture()]);

    renderPage();

    expect(screen.queryByRole("button", { name: "Pay rent" })).not.toBeInTheDocument();
    expect(screen.getByText(/reserved while the Client pays the rent/)).toBeInTheDocument();
  });

  it("lets a Client who already paid ask the server to check the gateway", () => {
    state.dealsController = dealsController([dealFixture()]);
    state.verifyMessage = "No completed payment was found for this Deal yet.";

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "I already paid — check status" }));

    expect(state.verifyMutate).toHaveBeenCalledWith("deal-12345678");
    expect(screen.getByText("No completed payment was found for this Deal yet.")).toBeInTheDocument();
  });

  it("does not offer the payment check on a completed Deal or to the House Owner", () => {
    state.dealsController = dealsController([dealFixture({ status: "COMPLETED" })]);
    renderPage();
    expect(screen.queryByRole("button", { name: /check status/ })).not.toBeInTheDocument();
    cleanup();

    state.user = { role: "HOUSE_OWNER" };
    state.dealsController = dealsController([dealFixture()]);
    renderPage();
    expect(screen.queryByRole("button", { name: /check status/ })).not.toBeInTheDocument();
  });

  it("shows the Deal as completed once the rent payment is verified", () => {
    state.dealsController = dealsController([
      dealFixture({ status: "COMPLETED", completedAt: "2026-09-19T12:00:00.000Z" }),
    ]);

    renderPage();

    expect(screen.getByText(/Payment received — this Deal is completed/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay rent" })).not.toBeInTheDocument();
  });

  it("never mentions an advance: the Client is asked for the whole agreed rent", () => {
    state.dealsController = dealsController([dealFixture()]);

    renderPage();

    expect(screen.queryByText(/advance/i)).not.toBeInTheDocument();
    expect(screen.getByText("Agreed monthly rent (due now)")).toBeInTheDocument();
    expect(screen.getByText(/Pay the agreed rent in one payment/)).toBeInTheDocument();
  });

  it("shows a completed Deal with its completion date and the commission split, and offers no payment", () => {
    state.dealsController = dealsController([
      dealFixture({ status: "COMPLETED", completedAt: "2026-09-19T12:00:00.000Z" }),
    ]);

    renderPage();

    expect(screen.getByText("COMPLETED")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Payment received — this Deal is completed on .*2026/);
    expect(screen.getByText((content) => content.replaceAll(/s/g, " ") === "BDT 250.00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pay rent" })).not.toBeInTheDocument();
  });

  it("still reads records created before rent-only payment as paid and completed", () => {
    for (const status of ["PAYMENT_CONFIRMED", "CONTACT_RELEASED"]) {
      state.dealsController = dealsController([dealFixture({ status })]);
      renderPage();
      expect(screen.getByRole("status")).toHaveTextContent(/this Deal is completed/);
      cleanup();
    }
  });

  it("surfaces a checkout error without hiding the Deal list", () => {
    state.dealsController = dealsController([dealFixture()]);
    state.checkoutController = checkoutController(vi.fn(), "The payment gateway is temporarily unavailable.");

    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("The payment gateway is temporarily unavailable.");
    expect(screen.getByRole("button", { name: "Pay rent" })).toBeInTheDocument();
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <MyDealsPage />
    </MemoryRouter>,
  );
}

function dealsController(deals: unknown[]) {
  return {
    isLoading: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    data: { deals },
    refetch: vi.fn(),
  };
}

function checkoutController(mutate = vi.fn(), checkoutError: string | null = null) {
  return {
    checkout: { isPending: false, mutate },
    checkoutError,
  };
}

function dealFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "deal-12345678",
    propertyId: "property-1",
    status: "AWAITING_PAYMENT",
    agreedRentAmountMinor: 250_000,
    commissionAmountMinor: 25_000,
    ownerPayoutAmountMinor: 225_000,
    revision: 0,
    ...overrides,
  };
}
