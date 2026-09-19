import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VerificationReviewPage } from "../../src/views/pages/VerificationReviewPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("../../src/controllers/verification/use-verification-review-controller", () => ({
  useVerificationReviewController: () => controllerMock.value,
}));

describe("VerificationReviewPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = createControllerState();
  });

  it("stacks the private-document decision controls on phones while preserving their names", () => {
    render(<VerificationReviewPage />);

    const approve = screen.getByRole("button", { name: "Approve" });
    expect(approve.parentElement).toHaveClass("grid-cols-1", "sm:grid-cols-2");
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  it("shows the applicant's submitted phone number so the reviewer can confirm it", () => {
    render(<VerificationReviewPage />);

    expect(screen.getByText("Phone: +8801712345678")).toBeInTheDocument();
  });

  it("says so when a legacy case has no phone number", () => {
    const state = createControllerState() as {
      queue: { data: { verificationCases: { phoneNumber: string | null }[] } };
    };
    state.queue.data.verificationCases[0]!.phoneNumber = null;
    controllerMock.value = state;

    render(<VerificationReviewPage />);

    expect(screen.getByText(/Phone: not provided/)).toBeInTheDocument();
  });

  it("shows the server-authoritative total and integrity exceptions", () => {
    controllerMock.value = createControllerState({
      queue: {
        isLoading: false,
        isError: false,
        isSuccess: true,
        isFetching: false,
        data: { verificationCases: [], total: 0, integrityExceptionCount: 2 },
        refetch: vi.fn(),
      },
      selectedCase: null,
    });

    render(<VerificationReviewPage />);

    expect(screen.getByText("0 actionable pending cases")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("2 cases require an operator integrity review");
  });
});

function createControllerState(overrides: Record<string, unknown> = {}) {
  const verificationCase = {
    id: "verification-case-1",
    applicant: { name: "Owner Example", email: "owner@example.com", role: "OWNER" },
    phoneNumber: "+8801712345678",
    documentCount: 1,
    submittedAt: "2026-08-26T00:00:00.000Z",
  };

  return {
    queue: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      isFetching: false,
      data: { verificationCases: [verificationCase], total: 1, integrityExceptionCount: 0 },
      refetch: vi.fn(),
    },
    documents: {
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: {
        documents: [{ id: "document-1", downloadUrl: "https://example.com/private-document" }],
        expiresAt: "2026-08-26T00:05:00.000Z",
      },
    },
    review: { isPending: false },
    selectedCase: verificationCase,
    rejectionReason: "",
    setRejectionReason: vi.fn(),
    actionError: null,
    openCase: vi.fn(),
    decide: vi.fn(),
    ...overrides,
  };
}
