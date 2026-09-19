/**
 * SMTP email provider adapter using Nodemailer + Gmail App Password.
 *
 * All email delivery in the platform flows through this module.
 * It wraps Nodemailer's SMTP transport and enforces the following contract:
 *
 * - In **development**, email errors are **swallowed** — delivery never fails
 *   a registration or resend request. The clickable verification link is always
 *   printed to the terminal console.
 * - In **production**, errors return as `{ ok: false, error: message }` so each
 *   controller can apply its security-appropriate response policy.
 * - When `SMTP_USER` / `SMTP_PASS` are absent, delivery is skipped gracefully
 *   with a warning and the verification link is still printed to the console.
 *
 * ## Gmail SMTP setup
 * Set the following in `.env.local`:
 * ```
 * SMTP_HOST=smtp.gmail.com
 * SMTP_PORT=465
 * SMTP_SECURE=true
 * SMTP_USER=your.address@gmail.com
 * SMTP_PASS=xxxx xxxx xxxx xxxx
 * EMAIL_FROM=Rental Platform <your.address@gmail.com>
 * ```
 *
 * Brand colours used in HTML templates are hardcoded from the design token source
 * (`globals.css`) so they work in email clients that cannot load CSS variables.
 *
 * @module smtp.provider
 */

import { env } from "../config/env.js";
import { getSmtpTransporter } from "../config/nodemailer.js";

// ─── Brand colours (mirrored from globals.css for email clients) ──────────────
const BRAND_BG = "#F9F8F6";
const BRAND_PRIMARY = "#403B22";
const BRAND_SURFACE = "#FFFFFF";
const BRAND_TEXT = "#0D1420";
const BRAND_TEXT_MUTED = "#4B5563";
const BRAND_BORDER = "#D6CCC2";

/** The result of an email send attempt. */
export interface EmailResult {
  /** `true` if the SMTP server accepted the message; `false` on any error. */
  ok: boolean;
  /** The Nodemailer message ID when delivery succeeded. */
  messageId?: string;
  /** The error message if the delivery failed. */
  error?: string;
}

// ─── Email verification ───────────────────────────────────────────────────────

/**
 * Sends a time-limited email verification link to a newly registered user.
 *
 * The verification URL format is:
 * `{primaryFrontendOrigin}/verify-email?token={rawToken}`
 *
 * In **development** mode, Nodemailer errors are swallowed and the verification
 * link is always printed to the terminal so the developer can click it directly.
 *
 * In **production**, errors propagate to the controller which surfaces them to
 * the client as a 500 `EMAIL_DELIVERY_FAILED` response.
 *
 * @param to                    - Recipient email address.
 * @param displayName           - User's display name for the salutation.
 * @param rawToken              - The 64-character raw verification token to embed in the link.
 * @param primaryFrontendOrigin - The frontend origin for constructing the verification URL.
 * @returns A promise resolving to an {@link EmailResult}.
 */
export async function sendVerificationEmail(
  to: string,
  displayName: string,
  rawToken: string,
  primaryFrontendOrigin: string,
): Promise<EmailResult> {
  const verificationUrl = `${primaryFrontendOrigin}/verify-email?token=${rawToken}`;
  return deliverAuthEmail({
    to,
    subject: "Verify your Rental Platform email address",
    html: buildVerificationEmailHtml(displayName, verificationUrl),
    developmentUrl: verificationUrl,
    type: "verification",
  });
}

/**
 * Sends a time-limited password-reset link without exposing the token outside the email.
 *
 * @param to - Recipient email address.
 * @param displayName - User display name for the email salutation.
 * @param rawToken - The raw one-time password-reset token.
 * @param primaryFrontendOrigin - Stable frontend origin used for the deep link.
 * @returns SMTP delivery result for controller-side operational logging.
 */
export async function sendPasswordResetEmail(
  to: string,
  displayName: string,
  rawToken: string,
  primaryFrontendOrigin: string,
): Promise<EmailResult> {
  const resetUrl = `${primaryFrontendOrigin}/reset-password?token=${rawToken}`;
  return deliverAuthEmail({
    to,
    subject: "Reset your Rental Platform password",
    html: buildPasswordResetEmailHtml(displayName, resetUrl),
    developmentUrl: resetUrl,
    type: "password reset",
  });
}

export async function sendAdminInvitationEmail(
  to: string,
  displayName: string,
  rawToken: string,
  primaryFrontendOrigin: string,
): Promise<EmailResult> {
  const invitationUrl = `${primaryFrontendOrigin}/accept-admin-invitation?token=${rawToken}`;
  return deliverAuthEmail({
    to,
    subject: "Your Rental Platform Admin invitation",
    html: buildAdminInvitationEmailHtml(displayName, invitationUrl),
    developmentUrl: invitationUrl,
    type: "admin invitation",
  });
}

/** Input used by the shared authentication-email delivery function. */
interface AuthEmailInput {
  to: string;
  subject: string;
  html: string;
  developmentUrl: string;
  type: "verification" | "password reset" | "admin invitation";
}

/**
 * Delivers an authentication email with consistent development and production error handling.
 * Raw token URLs are logged only in development and never in production.
 */
async function deliverAuthEmail({ to, subject, html, developmentUrl, type }: AuthEmailInput): Promise<EmailResult> {
  const fromAddress = env.emailFrom ?? `Rental Platform <${env.smtpUser ?? "noreply@example.com"}>`;

  if (env.nodeEnv === "development") {
    console.info(`[smtp.provider] DEVELOPMENT ${type.toUpperCase()} LINK: ${developmentUrl}`);
  }

  if (!env.smtpUser || !env.smtpPass) {
    console.warn("[smtp.provider] SMTP_USER / SMTP_PASS not set — email delivery skipped.");
    return { ok: true, messageId: "skipped-no-smtp-credentials" };
  }

  try {
    const transporter = getSmtpTransporter();
    const info = await transporter.sendMail({ from: fromAddress, to, subject, html });
    console.info(`[smtp.provider] ${type} email sent (messageId: ${info.messageId})`);
    return { ok: true, messageId: info.messageId as string };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);

    if (env.nodeEnv === "development") {
      console.warn(`[smtp.provider] SMTP ${type} error in development (swallowed): ${message}`);
      return { ok: true, messageId: "dev-swallowed-smtp-error" };
    }

    console.error(`[smtp.provider] SMTP ${type} email delivery failed:`, message);
    return { ok: false, error: message };
  }
}

// ─── Private HTML builder ─────────────────────────────────────────────────────

/**
 * Builds the branded HTML body for the verification email.
 * Inline styles are required because most email clients strip `<style>` tags.
 * Colours are taken directly from the brand token values in \`globals.css\`.
 *
 * @param displayName     - The user's display name for the salutation.
 * @param verificationUrl - The fully-formed verification deep link.
 * @returns HTML string suitable for the Nodemailer \`html\` field.
 */
function buildVerificationEmailHtml(displayName: string, verificationUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verify your email — Rental Platform</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_BG};font-family:Aptos,Inter,ui-sans-serif,system-ui,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:${BRAND_BG};padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width:520px;background-color:${BRAND_SURFACE};border:1px solid ${BRAND_BORDER};border-radius:12px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:40px 32px 0;">
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td valign="middle">
                    <span style="font-family:serif;font-size:20px;letter-spacing:0.22em;color:${BRAND_PRIMARY};">RENTAL</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px 32px;">
              <h1 style="margin:0 0 12px;font-family:serif;font-size:26px;font-weight:400;color:${BRAND_TEXT};">
                Verify your email address
              </h1>
              <p style="margin:0 0 8px;font-size:15px;color:${BRAND_TEXT};">
                Hello ${escapeHtml(displayName)},
              </p>
              <p style="margin:0 0 28px;font-size:15px;color:${BRAND_TEXT_MUTED};line-height:1.6;">
                Thank you for creating a Rental Platform account. Click the button below
                to verify your email address and activate your account.
                This link expires in <strong>24 hours</strong>.
              </p>
              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td align="left">
                    <a href="${verificationUrl}"
                       style="display:inline-block;background-color:${BRAND_PRIMARY};color:#f8f7f5;text-decoration:none;font-size:15px;font-weight:500;padding:12px 28px;border-radius:6px;letter-spacing:0.3px;">
                      Verify Email Address
                    </a>
                  </td>
                </tr>
              </table>
              <!-- Fallback link -->
              <p style="margin:28px 0 0;font-size:13px;color:${BRAND_TEXT_MUTED};line-height:1.6;">
                If the button does not work, copy and paste this link into your browser:<br />
                <a href="${verificationUrl}" style="color:${BRAND_PRIMARY};word-break:break-all;">${verificationUrl}</a>
              </p>
              <p style="margin:20px 0 0;font-size:13px;color:${BRAND_TEXT_MUTED};">
                If you did not create an account, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:20px 32px;border-top:1px solid ${BRAND_BORDER};">
              <p style="margin:0;font-size:12px;color:${BRAND_TEXT_MUTED};">
                © ${new Date().getFullYear()} Rental Platform. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Builds the branded HTML body for a one-hour password-reset email. */
function buildPasswordResetEmailHtml(displayName: string, resetUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset your password — Rental Platform</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_BG};font-family:Aptos,Inter,ui-sans-serif,system-ui,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:${BRAND_BG};padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:520px;background-color:${BRAND_SURFACE};border:1px solid ${BRAND_BORDER};border-radius:12px;overflow:hidden;">
        <tr><td style="padding:40px 32px 0;"><span style="font-family:serif;font-size:20px;letter-spacing:0.22em;color:${BRAND_PRIMARY};">RENTAL</span></td></tr>
        <tr><td style="padding:32px 32px;">
          <h1 style="margin:0 0 12px;font-family:serif;font-size:26px;font-weight:400;color:${BRAND_TEXT};">Reset your password</h1>
          <p style="margin:0 0 8px;font-size:15px;color:${BRAND_TEXT};">Hello ${escapeHtml(displayName)},</p>
          <p style="margin:0 0 28px;font-size:15px;color:${BRAND_TEXT_MUTED};line-height:1.6;">We received a request to reset your password. Use the button below to choose a new password. This link expires in <strong>one hour</strong> and can be used once.</p>
          <table cellpadding="0" cellspacing="0" width="100%"><tr><td align="left"><a href="${resetUrl}" style="display:inline-block;background-color:${BRAND_PRIMARY};color:#f8f7f5;text-decoration:none;font-size:15px;font-weight:500;padding:12px 28px;border-radius:6px;letter-spacing:0.3px;">Reset Password</a></td></tr></table>
          <p style="margin:28px 0 0;font-size:13px;color:${BRAND_TEXT_MUTED};line-height:1.6;">If the button does not work, copy and paste this link into your browser:<br /><a href="${resetUrl}" style="color:${BRAND_PRIMARY};word-break:break-all;">${resetUrl}</a></p>
          <p style="margin:20px 0 0;font-size:13px;color:${BRAND_TEXT_MUTED};">If you did not request a password reset, you can safely ignore this email.</p>
        </td></tr>
        <tr><td style="padding:20px 32px;border-top:1px solid ${BRAND_BORDER};"><p style="margin:0;font-size:12px;color:${BRAND_TEXT_MUTED};">© ${new Date().getFullYear()} Rental Platform. All rights reserved.</p></td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildAdminInvitationEmailHtml(displayName: string, invitationUrl: string): string {
  return `<!doctype html>
<html lang="en"><body style="margin:0;background:${BRAND_BG};font-family:Arial,sans-serif;color:${BRAND_TEXT};">
<table cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" style="padding:32px 16px;">
<table cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#fff;border:1px solid ${BRAND_BORDER};">
<tr><td style="padding:32px;">
<p style="margin:0 0 8px;font-size:15px;">Hello ${escapeHtml(displayName)},</p>
<h1 style="margin:0 0 16px;font-size:25px;">You were invited as an Admin</h1>
<p style="margin:0 0 24px;line-height:1.6;">A Super Admin invited you to Rental Platform. Use this one-time link within 24 hours to create your password. Permissions are granted separately after activation.</p>
<a href="${escapeHtml(invitationUrl)}" style="display:inline-block;background-color:${BRAND_PRIMARY};color:#fff;text-decoration:none;padding:13px 20px;">Accept Admin invitation</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.5;">If you did not expect this invitation, do not open the link and contact the platform operator.</p>
</td></tr></table></td></tr></table></body></html>`;
}

/**
 * Escapes HTML special characters to prevent XSS in email bodies.
 * Applied to all user-supplied values embedded in HTML templates.
 *
 * @param text - Raw string that may contain HTML-special characters.
 * @returns The escaped string safe for insertion into HTML.
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}
