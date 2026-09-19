import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { Navbar } from "../../src/views/layouts/shared/Navbar";

const authState = vi.hoisted(() => ({ user: null as null | { id: string } }));

vi.mock("../../src/app/AuthContext", () => ({
  useAuthContext: () => authState,
}));

describe("Navbar", () => {
  afterEach(cleanup);

  beforeEach(() => {
    authState.user = null;
  });

  it("marks the property route active and exposes an accessible mobile menu", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/properties"]}>
        <Navbar />
      </MemoryRouter>,
    );

    const menuButton = screen.getByRole("button", { name: "Open navigation menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await user.click(menuButton);
    expect(screen.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");

    const propertyLinks = screen.getAllByRole("link", { name: "Properties" });
    expect(propertyLinks).toHaveLength(2);
    for (const link of propertyLinks) {
      expect(link).toHaveAttribute("href", "/properties");
      expect(link).toHaveAttribute("aria-current", "page");
    }
    expect(screen.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
  });

  it("shows Dashboard to authenticated users", () => {
    authState.user = { id: "user-id" };

    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("link", { name: "Login" })).not.toBeInTheDocument();
  });
});
