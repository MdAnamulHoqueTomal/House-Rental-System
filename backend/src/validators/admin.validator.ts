import { ADMIN_PERMISSIONS } from "@rental/contracts";
import { z } from "zod";

const reasonSchema = z.string().trim().min(3).max(500);
const passwordSchema = z.string().min(8).max(128);

export const inviteAdminSchema = z.object({
  email: z.string().email().max(320).trim().toLowerCase(),
  displayName: z.string().trim().min(2).max(120),
  reason: reasonSchema,
});

export const acceptAdminInvitationSchema = z.object({
  token: z
    .string()
    .length(64)
    .regex(/^[0-9a-f]+$/),
  password: passwordSchema,
});

export const changeAdminPermissionSchema = z.object({
  permission: z.enum(ADMIN_PERMISSIONS),
  reason: reasonSchema,
});

export const deactivateAdminSchema = z.object({ reason: reasonSchema });
