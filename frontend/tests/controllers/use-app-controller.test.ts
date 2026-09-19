import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useAppController } from "../../src/controllers/app/use-app-controller";

describe("useAppController", () => {
  it("provides view-ready application identity", () => {
    const { result } = renderHook(() => useAppController());

    expect(result.current.name).toBe("Rental Platform");
  });
});
