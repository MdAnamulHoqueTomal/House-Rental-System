import { describe, expect, it, vi } from "vitest";

const { connectDatabaseMock } = vi.hoisted(() => ({
  connectDatabaseMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/config/database", () => ({
  connectDatabase: connectDatabaseMock,
}));

describe("Vercel Express entrypoint", () => {
  it("connects the database before exporting the shared Express app", async () => {
    const [{ app }, { default: vercelApp }] = await Promise.all([import("../../src/app"), import("../../app")]);

    expect(connectDatabaseMock).toHaveBeenCalledOnce();
    expect(vercelApp).toBe(app);
  });
});
