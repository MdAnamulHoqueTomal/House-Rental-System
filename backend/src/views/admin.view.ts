import type { AdminAccountDto, AdminPermission } from "@rental/contracts";

interface PresentableAdmin {
  _id: unknown;
  email: string;
  displayName: string;
  status: AdminAccountDto["status"];
  adminInvitationExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function presentAdminAccount(admin: PresentableAdmin, permissions: AdminPermission[]): AdminAccountDto {
  const invitationPending =
    admin.status === "DEACTIVATED" &&
    admin.adminInvitationExpiresAt !== null &&
    admin.adminInvitationExpiresAt.getTime() > Date.now();

  return {
    id: String(admin._id),
    email: admin.email,
    name: admin.displayName,
    status: admin.status,
    permissions: [...permissions].sort(),
    invitationPending,
    invitationExpiresAt: admin.adminInvitationExpiresAt?.toISOString() ?? null,
    createdAt: admin.createdAt.toISOString(),
    updatedAt: admin.updatedAt.toISOString(),
  };
}
