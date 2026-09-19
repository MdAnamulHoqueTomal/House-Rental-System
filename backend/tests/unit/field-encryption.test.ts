import { describe, expect, it } from "vitest";

import { decryptPrivateField, encryptPrivateField } from "../../src/utils/field-encryption";

const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("private field encryption", () => {
  it("round-trips private values with randomized authenticated envelopes", () => {
    const first = encryptPrivateField("+8801712345678", key);
    const second = encryptPrivateField("+8801712345678", key);
    expect(first).not.toBe(second);
    expect(first).not.toContain("+8801712345678");
    expect(decryptPrivateField(first, key)).toBe("+8801712345678");
  });

  it("fails closed for tampered ciphertext", () => {
    const envelope = encryptPrivateField("private", key);
    expect(() => decryptPrivateField(`${envelope}x`, key)).toThrowError(/configuration is invalid/i);
  });
});
