/**
 * Nodemailer SMTP transporter factory.
 *
 * Creates a singleton `nodemailer.Transporter` configured for Gmail SMTP
 * using a Google App Password. This module is the only place in the codebase
 * that imports `nodemailer` directly.
 *
 * ## Gmail SMTP setup
 * 1. Enable 2-Step Verification on your Google Account.
 * 2. Go to https://myaccount.google.com/apppasswords and generate a 16-character
 *    App Password named "Rental Platform".
 * 3. Set the following env vars:
 *    ```
 *    SMTP_HOST=smtp.gmail.com
 *    SMTP_PORT=465
 *    SMTP_SECURE=true
 *    SMTP_USER=your.address@gmail.com
 *    SMTP_PASS=xxxx xxxx xxxx xxxx   (the 16-char App Password, spaces ignored)
 *    EMAIL_FROM=Rental Platform <your.address@gmail.com>
 *    ```
 *
 * @module config/nodemailer
 */

import nodemailer from "nodemailer";
import type { BackendEnv } from "./env.js";
import { env } from "./env.js";

/** Singleton transporter reference — created once per process. */
let _transporter: nodemailer.Transporter | null = null;

/**
 * Returns a singleton Nodemailer transporter configured from environment variables.
 * Throws if any required SMTP credential is missing.
 *
 * @param config - The parsed backend environment (defaults to the live `env` singleton).
 * @returns A ready-to-use Nodemailer `Transporter`.
 */
export function getSmtpTransporter(config: BackendEnv = env): nodemailer.Transporter {
  if (_transporter) return _transporter;

  if (!config.smtpUser || !config.smtpPass) {
    throw new Error(
      "SMTP_USER and SMTP_PASS are required to create the SMTP transporter. " +
        "Set SMTP_USER to your Gmail address and SMTP_PASS to your Google App Password.",
    );
  }

  _transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure, // true → TLS on port 465
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass.replace(/\s/g, ""), // strip spaces from App Password copy-paste
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  return _transporter;
}

/**
 * Verifies the SMTP connection by opening a test socket.
 * Only called in development to surface credential errors early.
 *
 * @returns `true` if the connection is healthy, `false` otherwise.
 */
export async function verifySmtpConnection(): Promise<boolean> {
  try {
    const transporter = getSmtpTransporter();
    await transporter.verify();
    console.info("[nodemailer] SMTP connection verified successfully.");
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[nodemailer] SMTP connection verification failed:", message);
    return false;
  }
}

/**
 * Resets the singleton transporter.
 * Used in tests to allow re-initialization with different config.
 *
 * @internal
 */
export function _resetSmtpTransporter(): void {
  _transporter = null;
}
