import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { PermissionRoute } from "../../src/routes/PermissionRoute";

const authState = vi.hoisted(() => ({
  user: null as null | { role: "ADMIN" | "SUPER_ADMIN"; permissions: string[] },
}));

vi.mock("../../src/app/AuthContext", () => ({ useAuthContext: () => authState }));

describe("PermissionRoute", () => {
  afterEach(cleanup);
  beforeEach(() => {
    authState.user = null;
  });

  it("allows an Admin with the required live permission", () => {
    authState.user = { role: "ADMIN", permissions: ["LISTING_MANAGEMENT"] };
    renderRoute();
    expect(screen.getByRole("heading", { name: "Authorized review" })).toBeInTheDocument();
  });

  it("redirects an Admin without the required permission", () => {
    authState.user = { role: "ADMIN", permissions: ["USER_VERIFICATION"] };
    renderRoute();
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("allows the singleton Super Admin capability bypass", () => {
    authState.user = { role: "SUPER_ADMIN", permissions: [] };
    renderRoute();
    expect(screen.getByRole("heading", { name: "Authorized review" })).toBeInTheDocument();
  });

  it("allows an Admin when any permission in a route capability set is granted", () => {
    authState.user = { role: "ADMIN", permissions: ["AGENT_ASSIGNMENT"] };
    renderRoute(["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"]);
    expect(screen.getByRole("heading", { name: "Authorized review" })).toBeInTheDocument();
  });

  it("redirects an Admin with no permission from a route capability set", () => {
    authState.user = { role: "ADMIN", permissions: ["USER_VERIFICATION"] };
    renderRoute(["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"]);
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });
});

function renderRoute(permission: Parameters<typeof PermissionRoute>[0]["permission"] = "LISTING_MANAGEMENT") {
  render(
    <MemoryRouter initialEntries={["/review"]}>
      <Routes>
        <Route
          path="/review"
          element={
            <PermissionRoute permission={permission}>
              <h1>Authorized review</h1>
            </PermissionRoute>
          }
        />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
        <Route path="/login" element={<h1>Login</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}
