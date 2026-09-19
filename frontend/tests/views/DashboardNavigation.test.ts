import { describe, expect, it } from "vitest";

import { getDashboardNavigation } from "../../src/views/layouts/dashboard-navigation";

describe("getDashboardNavigation", () => {
  it("shows an Admin only the staff queues granted by current permissions", () => {
    const links = getDashboardNavigation({ role: "ADMIN", permissions: ["LISTING_MANAGEMENT"] });

    expect(links.some((link) => link.label === "Property Review")).toBe(true);
    expect(links.some((link) => link.label === "Verification Queue")).toBe(false);
    expect(links.some((link) => link.label === "Visit Operations")).toBe(false);
  });

  it("shows the shared visit queue for any one visit-operation permission", () => {
    const links = getDashboardNavigation({ role: "ADMIN", permissions: ["AGENT_ASSIGNMENT"] });

    expect(links.some((link) => link.to === "/admin/visits")).toBe(true);
  });

  it("keeps Agent management separate from assignment-only navigation", () => {
    const assignmentLinks = getDashboardNavigation({ role: "ADMIN", permissions: ["AGENT_ASSIGNMENT"] });
    const managementLinks = getDashboardNavigation({ role: "ADMIN", permissions: ["AGENT_MANAGEMENT"] });

    expect(assignmentLinks.some((link) => link.to === "/admin/agents")).toBe(false);
    expect(managementLinks.some((link) => link.to === "/admin/agents")).toBe(true);
    expect(managementLinks.some((link) => link.to === "/admin/visits")).toBe(false);
  });

  it("shows Super Admin every protected staff queue", () => {
    const links = getDashboardNavigation({ role: "SUPER_ADMIN", permissions: [] });

    expect(links.some((link) => link.label === "Property Review")).toBe(true);
    expect(links.some((link) => link.label === "Verification Queue")).toBe(true);
    expect(links.some((link) => link.label === "Visit Operations")).toBe(true);
    expect(links.some((link) => link.label === "Manage Admins")).toBe(true);
  });

  it("exposes only implemented participant destinations", () => {
    const clientLinks = getDashboardNavigation({ role: "CLIENT", permissions: [] });
    const ownerLinks = getDashboardNavigation({ role: "HOUSE_OWNER", permissions: [] });

    expect(clientLinks.map((link) => link.to)).toEqual([
      "/dashboard",
      "/notifications",
      "/profile",
      "/properties",
      "/verification",
      "/my-visits",
      "/my-deals",
    ]);
    expect(ownerLinks.map((link) => link.to)).toEqual([
      "/dashboard",
      "/notifications",
      "/profile",
      "/my-properties",
      "/verification",
      "/my-visits",
      "/my-deals",
    ]);
  });
});
