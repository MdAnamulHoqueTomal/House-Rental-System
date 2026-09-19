import { describe, expect, it } from "vitest";

import { getAdminManagementErrorMessage } from "../../src/controllers/admin/use-admin-management-controller";

describe("Admin management controller", () => {
  it("maps invitation delivery failures without exposing internals", () => {
    expect(getAdminManagementErrorMessage({ error: { code: "ADMIN_INVITATION_DELIVERY_FAILED" } })).toContain("SMTP");
    expect(getAdminManagementErrorMessage({ error: { code: "DATABASE_INTERNAL" } })).toBe(
      "The Admin management action could not be completed.",
    );
  });
});
