import type { AdminPermission } from "@rental/contracts";
import type { RequestHandler } from "express";

import { env } from "../config/env.js";
import { asyncHandler } from "../middleware/async-handler.js";
import { sendAdminInvitationEmail } from "../providers/smtp.provider.js";
import * as adminService from "../services/admin.service.js";
import { successEnvelope } from "../utils/envelopes.js";
import { HttpError } from "../utils/http-error.js";
import { presentAdminAccount } from "../views/admin.view.js";

export const list: RequestHandler = asyncHandler(async (_request, response) => {
  const admins = await adminService.listManagedAdmins();
  response.json(
    successEnvelope({
      admins: admins.map(({ admin, permissions }) => presentAdminAccount(admin, permissions)),
    }),
  );
});

export const invite: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { email: string; displayName: string; reason: string };
  const result = await adminService.inviteAdmin(request.authenticatedUser!, body, actionMeta(request));
  const delivery = await sendAdminInvitationEmail(
    result.admin.email,
    result.admin.displayName,
    result.rawToken,
    env.primaryFrontendOrigin,
  );
  if (!delivery.ok) {
    throw new HttpError(
      502,
      "ADMIN_INVITATION_DELIVERY_FAILED",
      "The invitation was secured but email delivery failed. Reissue it after SMTP is restored.",
    );
  }
  response.status(201).json(
    successEnvelope({
      admin: presentAdminAccount(result.admin, []),
      message: "Admin invitation sent. It expires in 24 hours and can be used only once.",
    }),
  );
});

export const acceptInvitation: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { token: string; password: string };
  await adminService.acceptAdminInvitation(body.token, body.password, actionMeta(request));
  response.json(successEnvelope({ message: "Admin account activated. Sign in with your new password." }));
});

export const grantPermission: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { permission: AdminPermission; reason: string };
  const permissions = await adminService.grantPermission(
    request.authenticatedUser!,
    String(request.params.adminId ?? ""),
    body.permission,
    body.reason,
    actionMeta(request),
  );
  response.json(successEnvelope({ permissions }));
});

export const revokePermission: RequestHandler = asyncHandler(async (request, response) => {
  const body = request.body as { permission: AdminPermission; reason: string };
  const permissions = await adminService.revokePermission(
    request.authenticatedUser!,
    String(request.params.adminId ?? ""),
    body.permission,
    body.reason,
    actionMeta(request),
  );
  response.json(successEnvelope({ permissions }));
});

export const deactivate: RequestHandler = asyncHandler(async (request, response) => {
  const admin = await adminService.deactivateAdmin(
    request.authenticatedUser!,
    String(request.params.adminId ?? ""),
    (request.body as { reason: string }).reason,
    actionMeta(request),
  );
  response.json(successEnvelope({ admin: presentAdminAccount(admin, []) }));
});

function actionMeta(request: Parameters<RequestHandler>[0]) {
  return {
    requestId: request.requestId,
    ipAddress: request.ip ?? "unknown",
    userAgent: String(request.headers["user-agent"] ?? "unknown"),
  };
}
