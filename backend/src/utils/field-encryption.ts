import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { HttpError } from "./http-error.js";

const VERSION = "v1";

/** Encrypts private directory data into one versioned AES-256-GCM envelope. */
export function encryptPrivateField(value: string, hexKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(hexKey, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/** Decrypts a versioned private-field envelope; malformed/key-mismatch data fails closed. */
export function decryptPrivateField(envelope: string, hexKey: string): string {
  try {
    const [version, iv, authTag, ciphertext, extra] = envelope.split(".");
    if (version !== VERSION || !iv || !authTag || !ciphertext || extra) throw new Error("Invalid envelope");
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(hexKey, "hex"), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(authTag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new HttpError(503, "PRIVATE_FIELD_KEY_INVALID", "Private-field encryption configuration is invalid.");
  }
}
