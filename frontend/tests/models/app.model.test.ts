import { describe, expect, it } from "vitest";

import { getAppIdentity } from "../../src/models/app/app.model";

describe("app model", () => {
  it("derives its identity from the shared contract", () => {
    expect(getAppIdentity()).toEqual({
      name: "Rental Platform",
      architecture: "Separate frontend and backend · MVC enforced",
    });
  });
});
