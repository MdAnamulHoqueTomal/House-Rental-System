import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { AcceptAdminInvitationPage } from "../../src/views/pages/AcceptAdminInvitationPage";

const mocks = vi.hoisted(() => ({ value: null as unknown, token: "" }));
vi.mock("../../src/controllers/admin/use-accept-admin-invitation-controller", () => ({
  useAcceptAdminInvitationController: (token: string) => {
    mocks.token = token;
    return mocks.value;
  },
}));

describe("AcceptAdminInvitationPage", () => {
  afterEach(cleanup);

  it("passes the one-time token to the controller and submits valid credentials", () => {
    const submit = vi.fn();
    mocks.value = {
      password: "secure-password",
      setPassword: vi.fn(),
      confirmation: "secure-password",
      setConfirmation: vi.fn(),
      error: null,
      validationError: null,
      acceptance: { isPending: false, isSuccess: false },
      submit,
      canSubmit: true,
    };
    const token = "a".repeat(64);
    render(
      <MemoryRouter initialEntries={[`/accept-admin-invitation?token=${token}`]}>
        <AcceptAdminInvitationPage />
      </MemoryRouter>,
    );

    expect(mocks.token).toBe(token);
    fireEvent.click(screen.getByRole("button", { name: "Activate Admin account" }));
    expect(submit).toHaveBeenCalledOnce();
  });
});
