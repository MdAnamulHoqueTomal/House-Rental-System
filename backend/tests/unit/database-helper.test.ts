import { describe, expect, it } from "vitest";

import { assertSafeTestDatabaseName } from "../helpers/database";

describe("test database cleanup guard", () => {
  it("allows only the approved test database prefix", () => {
    expect(() => assertSafeTestDatabaseName("property_rental_test_123")).not.toThrow();
    expect(() => assertSafeTestDatabaseName("property_rental_development")).toThrow(
      "Refusing to drop non-test database",
    );
    expect(() => assertSafeTestDatabaseName("property_rental_production")).toThrow(
      "Refusing to drop non-test database",
    );
  });
});
