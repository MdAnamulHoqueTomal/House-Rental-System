import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resetPasswordMock = vi.hoisted(() => vi.fn());

vi.mock("../../src/models/api/auth.api", () => ({
  resetPassword: resetPasswordMock,
}));

import { ResetPasswordPage } from "../../src/views/pages/ResetPasswordPage";

const validToken = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";

/** Renders the reset page with its required router and query-client providers. */
function renderPage(entry: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <ResetPasswordPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    resetPasswordMock.mockReset();
  });

  it("guides users to request a new link when the token is absent", () => {
    renderPage("/reset-password");

    expect(screen.getByRole("heading", { name: "Reset link unavailable" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request password reset" })).toHaveAttribute("href", "/forgot-password");
  });

  it("submits a valid token and matching password, then confirms completion", async () => {
    const user = userEvent.setup();
    resetPasswordMock.mockResolvedValue({ message: "Password reset." });
    renderPage(`/reset-password?token=${validToken}`);

    await user.type(screen.getByLabelText("New password"), "ReplacementPassword123!");
    await user.type(screen.getByLabelText("Confirm new password"), "ReplacementPassword123!");
    await user.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(resetPasswordMock).toHaveBeenCalledWith(validToken, "ReplacementPassword123!");
    });
    expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to login" })).toHaveAttribute("href", "/login");
  });

  it("shows client-side confirmation validation before requesting a reset", async () => {
    const user = userEvent.setup();
    renderPage(`/reset-password?token=${validToken}`);

    await user.type(screen.getByLabelText("New password"), "ReplacementPassword123!");
    await user.type(screen.getByLabelText("Confirm new password"), "DifferentPassword123!");
    await user.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(resetPasswordMock).not.toHaveBeenCalled();
  });
});
