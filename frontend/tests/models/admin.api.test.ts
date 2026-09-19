import { afterEach, describe, expect, it, vi } from "vitest";

import {
  acceptAdminInvitation,
  changeAdminPermission,
  deactivateAdmin,
  getManagedAdmins,
  inviteAdmin,
} from "../../src/models/api/admin.api";

describe("Admin management API transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the protected management and public invitation endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ data: { admins: [], permissions: [], message: "ok", admin: {} } }), {
          status: 200,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await getManagedAdmins();
    await inviteAdmin({ email: "admin@example.com", displayName: "Admin", reason: "Operational coverage" });
    await changeAdminPermission({
      adminId: "admin/unsafe",
      permission: "USER_VERIFICATION",
      action: "grant",
      reason: "Review identity cases",
    });
    await deactivateAdmin({ adminId: "admin/unsafe", reason: "Assignment completed" });
    await acceptAdminInvitation({ token: "a".repeat(64), password: "secure-password" });

    expect(fetchMock).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/admin-management$/), expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/\/admin-management\/admin%2Funsafe\/permissions\/grant$/),
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      expect.stringMatching(/\/admin-management\/invitations\/accept$/),
      expect.objectContaining({ method: "POST" }),
    );
  });
});
