import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfilePage } from "../../src/views/pages/ProfilePage";

const mocks = vi.hoisted(() => ({ user: null as unknown, controllerOverrides: {} as Record<string, unknown> }));

vi.mock("../../src/app/AuthContext", () => ({
  useAuthContext: () => ({ user: mocks.user }),
}));

const phoneMocks = vi.hoisted(() => ({ overrides: {} as Record<string, unknown> }));

vi.mock("../../src/controllers/auth/use-phone-number-controller", () => ({
  usePhoneNumberController: () => ({
    user: mocks.user,
    register: () => ({}),
    onSubmit: (e?: Event) => e?.preventDefault(),
    errors: {},
    isPending: false,
    isEditing: false,
    requiresReverification: false,
    startEditing: vi.fn(),
    cancelEditing: vi.fn(),
    successMessage: null,
    errorMessage: null,
    ...phoneMocks.overrides,
  }),
}));

// Stub the profile controller to avoid requiring a QueryClientProvider in these unit tests.
vi.mock("../../src/controllers/auth/use-profile-controller", () => ({
  useProfileController: () => ({
    user: mocks.user,
    register: () => ({}),
    onSubmit: (e?: Event) => e?.preventDefault(),
    errors: {},
    isPending: false,
    isEditing: false,
    startEditing: vi.fn(),
    cancelEditing: vi.fn(),
    successMessage: null,
    errorMessage: null,
    ...mocks.controllerOverrides,
  }),
}));

describe("ProfilePage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.user = publicUser();
    mocks.controllerOverrides = {};
    phoneMocks.overrides = {};
  });

  it("renders safe participant identity and verification fields", () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Verified User" })).toBeInTheDocument();
    expect(screen.getByText("user@example.com")).toBeInTheDocument();
    expect(screen.getByText("APPROVED")).toBeInTheDocument();
    expect(screen.getByText("participant-scoped access", { exact: false })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/password|token|private document/i);
  });

  it("keeps profile fields read-only until editing is explicitly started", () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Display name" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit display name" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save name/i })).not.toBeInTheDocument();
  });

  it("provides save and cancel controls while editing", async () => {
    const user = userEvent.setup();
    const cancelEditing = vi.fn();
    mocks.controllerOverrides = { isEditing: true, cancelEditing };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: /Save name/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancelEditing).toHaveBeenCalledOnce();
  });

  it("shows a verified phone number without offering verification again", () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    const section = screen.getByRole("region", { name: "Phone number" });
    expect(section).toHaveTextContent("+8801712345678");
    expect(section).toHaveTextContent("VERIFIED");
    expect(screen.getByRole("button", { name: "Change phone number" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Go to identity verification" })).not.toBeInTheDocument();
  });

  it("requires a Client without a phone number to add one before identity verification", () => {
    mocks.user = { ...publicUser(), phoneNumber: null, phoneVerifiedAt: null, verificationStatus: null };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    const section = screen.getByRole("region", { name: "Phone number" });
    expect(section).toHaveTextContent("NOT ADDED");
    expect(section).toHaveTextContent("cannot submit identity verification documents without it");
    expect(screen.getByRole("button", { name: "Add phone number" })).toBeInTheDocument();
  });

  it("points a saved but unconfirmed number at identity verification", () => {
    mocks.user = { ...publicUser(), phoneVerifiedAt: null, verificationStatus: null };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("region", { name: "Phone number" })).toHaveTextContent("AWAITING VERIFICATION");
    expect(screen.getByRole("link", { name: "Go to identity verification" })).toHaveAttribute("href", "/verification");
  });

  it("warns an approved account that changing the number means verifying again", () => {
    phoneMocks.overrides = { isEditing: true, requiresReverification: true };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText("Phone number", { exact: false, selector: "input" })).toBeInTheDocument();
    expect(screen.getByText(/staff must verify your account again/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save phone number" })).toBeInTheDocument();
  });

  it("shows the server's reason when the number cannot be saved", () => {
    phoneMocks.overrides = { isEditing: true, errorMessage: "Your identity verification is awaiting review." };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("awaiting review");
  });

  it("offers no phone number section to Admins", () => {
    mocks.user = { ...publicUser(), role: "ADMIN", verificationStatus: null, phoneNumber: null, phoneVerifiedAt: null };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("region", { name: "Phone number" })).not.toBeInTheDocument();
  });

  it("shows only the Admin's public permission catalog", () => {
    mocks.user = {
      ...publicUser(),
      role: "ADMIN",
      verificationStatus: null,
      permissions: ["LISTING_MANAGEMENT", "VISIT_COORDINATION"],
    };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("list", { name: "Granted permissions" })).toHaveTextContent("LISTING MANAGEMENT");
    expect(screen.queryByText("Identity verification")).not.toBeInTheDocument();
  });

  it("explains privileged Super Admin access without exposing private material", () => {
    mocks.user = { ...publicUser(), role: "SUPER_ADMIN", verificationStatus: null, permissions: [] };
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/limited to this single Super Admin account/)).toBeInTheDocument();
  });
});

function publicUser() {
  return {
    id: "user-1",
    email: "user@example.com",
    name: "Verified User",
    role: "CLIENT",
    status: "ACTIVE",
    emailVerifiedAt: "2026-08-01T00:00:00.000Z",
    verificationStatus: "APPROVED",
    phoneNumber: "+8801712345678",
    phoneVerifiedAt: "2026-08-02T00:00:00.000Z",
    permissions: [],
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  };
}
