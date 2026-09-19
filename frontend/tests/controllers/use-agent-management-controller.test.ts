import { describe, expect, it } from "vitest";

import {
  agentDirectoryErrorMessage,
  agentManagementErrorMessage,
} from "../../src/controllers/agents/use-agent-management-controller";

describe("Agent management controller", () => {
  it("maps safe conflict guidance", () => {
    expect(agentManagementErrorMessage({ error: { code: "AGENT_EMAIL_CONFLICT" } })).toContain("already uses");
    expect(agentManagementErrorMessage({ error: { code: "AGENT_REVISION_CONFLICT" } })).toContain("another session");
    expect(agentManagementErrorMessage({ error: { code: "UNKNOWN_INTERNAL" } })).toBe(
      "The Agent management action could not be completed.",
    );
  });

  it("names the missing encryption key instead of blaming permissions when the directory cannot load", () => {
    expect(agentDirectoryErrorMessage({ error: { code: "PRIVATE_FIELD_KEY_NOT_CONFIGURED" } })).toContain(
      "PRIVATE_FIELD_ENCRYPTION_KEY",
    );
    expect(agentDirectoryErrorMessage({ error: { code: "PRIVATE_FIELD_KEY_INVALID" } })).toContain("does not match");
    expect(agentDirectoryErrorMessage({ error: { code: "FORBIDDEN" } })).toContain("Agent management permission");
    expect(agentDirectoryErrorMessage(new Error("network"))).toContain("could not be loaded");
  });

  it("shows the server's validation messages so a rejected form says what to fix", () => {
    const rejected = {
      error: {
        code: "VALIDATION_FAILED",
        details: [
          { field: "phone", message: "Enter a valid phone number, for example 01712345678 or +8801712345678." },
          { field: "whatsappPhone", message: "Enter a valid phone number, for example 01712345678 or +8801712345678." },
        ],
      },
    };

    const message = agentManagementErrorMessage(rejected);

    expect(message).toContain("Enter a valid phone number");
    expect(message.match(/Enter a valid phone number/g)).toHaveLength(1);
    expect(agentManagementErrorMessage({ error: { code: "VALIDATION_FAILED", details: [] } })).toContain(
      "Check the form",
    );
  });

  it("tells staff creating an Agent that the server key is missing", () => {
    expect(agentManagementErrorMessage({ error: { code: "PRIVATE_FIELD_KEY_NOT_CONFIGURED" } })).toContain(
      "PRIVATE_FIELD_ENCRYPTION_KEY",
    );
  });
});
