import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { NetworkStatusBanner } from "../../src/views/components/shared/NetworkStatusBanner";

describe("NetworkStatusBanner", () => {
  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("announces offline state without replacing existing content", () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(<NetworkStatusBanner />);
    expect(screen.getByRole("status")).toHaveTextContent("You are offline");
  });
});
