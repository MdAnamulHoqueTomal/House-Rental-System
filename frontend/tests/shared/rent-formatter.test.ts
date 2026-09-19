import { describe, expect, it } from "vitest";

import { formatRent, formatRentAmount } from "../../src/shared/rent-formatter";

describe("rent-formatter (PCR-05)", () => {
  it("formatRent includes 'per month' and never uses /mo", () => {
    const result = formatRent(68000_00);
    expect(result).toContain("per month");
    expect(result).not.toMatch(/\/mo\b/i);
    expect(result).not.toMatch(/\bMo\b/);
  });

  it("formatRent converts minor units to major correctly", () => {
    // 68,000 BDT in minor units = 6,800,000 paisa
    const result = formatRent(6_800_000);
    expect(result).toContain("68,000");
  });

  it("formatRentAmount returns the BDT amount without a monthly suffix", () => {
    const result = formatRentAmount(4_200_000);
    expect(result).toContain("42,000");
    expect(result).not.toContain("per month");
  });

  it("formatRent handles zero rent without throwing", () => {
    const result = formatRent(0);
    expect(result).toContain("per month");
    expect(result).toMatch(/0/);
  });

  it("formatRent and formatRentAmount are consistent for the same input", () => {
    const minor = 8_800_000;
    expect(formatRent(minor)).toContain(formatRentAmount(minor));
  });
});
