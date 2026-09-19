import type { AdminAccountDto, AdminPermission } from "@rental/contracts";

import { apiRequest } from "./api-client";

export const getManagedAdmins = (signal: AbortSignal | null = null) =>
  apiRequest<{ admins: AdminAccountDto[] }>("/admin-management", { signal });

export const inviteAdmin = (input: { email: string; displayName: string; reason: string }) =>
  apiRequest<{ admin: AdminAccountDto; message: string }>("/admin-management", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const changeAdminPermission = (input: {
  adminId: string;
  permission: AdminPermission;
  action: "grant" | "revoke";
  reason: string;
}) =>
  apiRequest<{ permissions: AdminPermission[] }>(
    `/admin-management/${encodeURIComponent(input.adminId)}/permissions/${input.action}`,
    { method: "POST", body: JSON.stringify({ permission: input.permission, reason: input.reason }) },
  );

export const deactivateAdmin = (input: { adminId: string; reason: string }) =>
  apiRequest<{ admin: AdminAccountDto }>(`/admin-management/${encodeURIComponent(input.adminId)}/deactivate`, {
    method: "POST",
    body: JSON.stringify({ reason: input.reason }),
  });

export const acceptAdminInvitation = (input: { token: string; password: string }) =>
  apiRequest<{ message: string }>("/admin-management/invitations/accept", {
    method: "POST",
    body: JSON.stringify(input),
  });
