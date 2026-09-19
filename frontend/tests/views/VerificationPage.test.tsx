import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VerificationPage } from "../../src/views/pages/VerificationPage";

const controllerMock = vi.hoisted(() => ({ value: null as unknown, user: null as unknown }));

vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => ({ user: controllerMock.user }) }));

vi.mock("../../src/controllers/verification/use-verification-controller", () => ({
  useVerificationController: () => controllerMock.value,
}));

describe("VerificationPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    controllerMock.value = createControllerState();
    controllerMock.user = { phoneNumber: "+8801712345678" };
  });

  it("announces document-upload status and exposes upload failures as alerts", () => {
    controllerMock.value = createControllerState({
      documents: [{ id: "document-1" }],
      error: "Private document upload failed: timed out.",
    });
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("1 private document ready");
    expect(screen.getByRole("alert")).toHaveTextContent("Private document upload failed: timed out.");
  });
  it("shows the phone number staff will confirm, with a link to change it", () => {
    renderPage();

    expect(screen.getByText("+8801712345678")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change it on your profile" })).toHaveAttribute("href", "/profile");
  });

  it("blocks submission and points to the profile while no phone number is saved", () => {
    controllerMock.user = { phoneNumber: null };
    controllerMock.value = createControllerState({ documents: [{ id: "document-1" }] });
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Add your phone number on your profile");
    expect(screen.getByRole("link", { name: "Add phone number" })).toHaveAttribute("href", "/profile");
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  });

  it("lets a Client with a phone number and a document submit", () => {
    controllerMock.value = createControllerState({ documents: [{ id: "document-1" }] });
    renderPage();

    expect(screen.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  });
});

function renderPage() {
  render(
    <MemoryRouter>
      <VerificationPage />
    </MemoryRouter>,
  );
}

function createControllerState(overrides: Record<string, unknown> = {}) {
  return {
    documents: [],
    error: null,
    cases: {
      isLoading: false,
      isError: false,
      data: { verificationCases: [] },
    },
    submit: { isPending: false, mutate: vi.fn() },
    choose: vi.fn(),
    isUploading: false,
    uploadProgress: 0,
    cancelUpload: vi.fn(),
    ...overrides,
  };
}
