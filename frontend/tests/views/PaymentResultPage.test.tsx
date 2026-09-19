import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { PaymentResultPage } from "../../src/views/pages/PaymentResultPage";

const state = vi.hoisted(() => ({
  controller: null as unknown,
  verifyMutate: null as unknown as ReturnType<typeof vi.fn>,
  verifyMessage: null as string | null,
}));
vi.mock("../../src/controllers/deals/use-my-deals-controller", () => ({
  useMyDealsController: () => state.controller,
}));
vi.mock("../../src/controllers/deals/use-verify-payment-controller", () => ({
  useVerifyPaymentController: () => ({
    verify: { mutate: state.verifyMutate, isPending: false },
    verifyMessage: state.verifyMessage,
  }),
}));

describe("PaymentResultPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    state.controller = dealsController([]);
    state.verifyMutate = vi.fn();
    state.verifyMessage = null;
  });

  it("shows an informational success message without treating the redirect as authoritative", () => {
    renderPage("/payments/result?status=success&tran_id=txn_abc");

    expect(screen.getByRole("heading", { name: "Payment submitted" })).toBeInTheDocument();
    expect(screen.getByText(/only shows redirect status/)).toBeInTheDocument();
  });

  it("shows a failure message for a fail redirect", () => {
    renderPage("/payments/result?status=fail&tran_id=txn_abc");

    expect(screen.getByRole("heading", { name: "Payment did not complete" })).toBeInTheDocument();
  });

  it("shows a cancellation message for a cancel redirect", () => {
    renderPage("/payments/result?status=cancel");

    expect(screen.getByRole("heading", { name: "Payment cancelled" })).toBeInTheDocument();
  });

  it("reports a confirmed Deal once the refetched authoritative data shows one", () => {
    state.controller = dealsController([{ id: "deal-1", status: "COMPLETED" }]);

    renderPage("/payments/result?status=success&tran_id=txn_abc");

    expect(screen.getByText(/is completed — its rent payment was verified/)).toBeInTheDocument();
  });

  it("does not claim a confirmed Deal exists before the authoritative data shows one", () => {
    state.controller = dealsController([{ id: "deal-1", status: "AWAITING_PAYMENT" }]);

    renderPage("/payments/result?status=success&tran_id=txn_abc");

    expect(screen.getByText(/No Deal on your account shows a verified payment yet/)).toBeInTheDocument();
  });

  it("asks the server to check each awaiting Deal with the gateway once after a success redirect", () => {
    state.controller = dealsController([
      { id: "deal-1", status: "AWAITING_PAYMENT" },
      { id: "deal-2", status: "COMPLETED" },
    ]);

    renderPage("/payments/result?status=success&tran_id=txn_abc");

    expect(state.verifyMutate).toHaveBeenCalledTimes(1);
    expect(state.verifyMutate).toHaveBeenCalledWith("deal-1");
  });

  it("does not check the gateway after a failed or cancelled redirect", () => {
    state.controller = dealsController([{ id: "deal-1", status: "AWAITING_PAYMENT" }]);

    renderPage("/payments/result?status=fail");

    expect(state.verifyMutate).not.toHaveBeenCalled();
  });

  it("offers a manual check and shows the server's answer when the payment is not found yet", () => {
    state.controller = dealsController([{ id: "deal-1", status: "AWAITING_PAYMENT" }]);
    state.verifyMessage = "No completed payment was found for this Deal yet.";

    renderPage("/payments/result?status=cancel");
    fireEvent.click(screen.getByRole("button", { name: "Check payment now" }));

    expect(state.verifyMutate).toHaveBeenCalledWith("deal-1");
    expect(screen.getByText("No completed payment was found for this Deal yet.")).toBeInTheDocument();
  });
});

function renderPage(initialPath: string) {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <PaymentResultPage />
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
