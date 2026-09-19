import { randomUUID } from "node:crypto";

import type { AdminPermission } from "@rental/contracts";
import request from "supertest";
import { type Types } from "mongoose";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AdminPermissionGrantModel } from "../../src/models/AdminPermissionGrant";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { AuditLogModel } from "../../src/models/AuditLog";
import { UserModel } from "../../src/models/User";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const BASE = "/api/v1/agent-management";
const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const validAgent = {
  displayName: "Dhaka Field Agent",
  email: "field-agent@example.com",
  phone: "+8801712345678",
  whatsappPhone: "+8801812345678",
  reason: "Add an Agent for confirmed property visits.",
};

describe.sequential("Agent management", () => {
  beforeAll(startTestDatabase);
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("creates encrypted non-login profiles with an audited server-generated code", async () => {
    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");
    const response = await request(app).post(BASE).set(auth(manager.id)).send(validAgent).expect(201);

    expect(response.body.data.agent).toMatchObject({
      displayName: validAgent.displayName,
      email: validAgent.email,
      phone: validAgent.phone,
      whatsappPhone: validAgent.whatsappPhone,
      complete: true,
      revision: 0,
    });
    expect(response.body.data.agent.employeeCode).toMatch(/^AGT-[A-F0-9]{12}$/);
    expect(await UserModel.countDocuments({ email: validAgent.email })).toBe(0);

    const stored = await AgentProfileModel.findOne({ email: validAgent.email })
      .select("+phoneEncrypted +whatsappPhoneEncrypted")
      .lean();
    expect(stored?.phoneEncrypted).not.toContain(validAgent.phone);
    expect(stored?.whatsappPhoneEncrypted).not.toContain(validAgent.whatsappPhone);

    const audit = await AuditLogModel.findOne({ action: "AGENT_CREATED" }).lean();
    expect(JSON.stringify(audit)).not.toContain(validAgent.phone);
    expect(JSON.stringify(audit)).not.toContain(validAgent.whatsappPhone);
  });

  it("accepts local Bangladesh numbers, stores them in E.164, and explains a rejected number", async () => {
    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");

    const created = await request(app)
      .post(BASE)
      .set(auth(manager.id))
      .send({ ...validAgent, phone: "01712-345678", whatsappPhone: "01812345678" })
      .expect(201);
    expect(created.body.data.agent).toMatchObject({ phone: "+8801712345678", whatsappPhone: "+8801812345678" });

    const rejected = await request(app)
      .post(BASE)
      .set(auth(manager.id))
      .send({ ...validAgent, email: "second-agent@example.com", phone: "12345678" });
    expect(rejected.status).toBeGreaterThanOrEqual(400);
    expect(rejected.status).toBeLessThan(500);
    expect(rejected.body.error.details).toEqual([
      expect.objectContaining({ field: "phone", message: expect.stringContaining("valid phone number") }),
    ]);
  });

  it("separates profile management from assignment and rejects mass assignment", async () => {
    const assigner = await createAdmin("assigner@example.com", "AGENT_ASSIGNMENT");
    await request(app).get(BASE).set(auth(assigner.id)).expect(403);
    await request(app).post(BASE).set(auth(assigner.id)).send(validAgent).expect(403);

    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");
    await request(app)
      .post(BASE)
      .set(auth(manager.id))
      .send({ ...validAgent, employeeCode: "CONTROLLED", status: "ACTIVE" })
      .expect(400);
  });

  it("returns a stable duplicate-email conflict without checking User emails", async () => {
    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");
    await UserModel.create({
      email: validAgent.email,
      displayName: "Unrelated user",
      passwordHash: "hash",
      role: "CLIENT",
      emailVerifiedAt: new Date(),
    });
    await request(app).post(BASE).set(auth(manager.id)).send(validAgent).expect(201);
    await request(app)
      .post(BASE)
      .set(auth(manager.id))
      .send({ ...validAgent, displayName: "Duplicate" })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("AGENT_EMAIL_CONFLICT"));
  });

  it("updates status conditionally and rejects stale revisions without partial audit", async () => {
    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");
    const created = await request(app).post(BASE).set(auth(manager.id)).send(validAgent).expect(201);
    const id = created.body.data.agent.id as string;

    const updated = await request(app)
      .patch(`${BASE}/${id}`)
      .set(auth(manager.id))
      .send({ status: "SUSPENDED", available: false, expectedRevision: 0, reason: "Temporary leave." })
      .expect(200);
    expect(updated.body.data.agent).toMatchObject({ status: "SUSPENDED", available: false, revision: 1 });

    await request(app)
      .patch(`${BASE}/${id}`)
      .set(auth(manager.id))
      .send({ displayName: "Stale Name", expectedRevision: 0, reason: "Stale browser state." })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe("AGENT_REVISION_CONFLICT"));
    expect(await AuditLogModel.countDocuments({ action: "AGENT_UPDATED", targetId: id })).toBe(1);
  });

  it("keeps incomplete legacy records readable but excludes them from assignable results", async () => {
    const manager = await createAdmin("manager@example.com", "AGENT_MANAGEMENT");
    await grant(manager._id, "AGENT_ASSIGNMENT");
    await AgentProfileModel.create({
      employeeCode: "AGT-LEGACY001",
      displayName: "Legacy Agent",
      phoneEncrypted: "legacy-encrypted-value",
      email: null,
    });
    const response = await request(app).get(BASE).set(auth(manager.id)).expect(200);
    expect(response.body.data.agents[0]).toMatchObject({ email: null, whatsappPhone: null, complete: false });
    const assignment = await request(app).get("/api/v1/visits/assignable-agents").set(auth(manager.id)).expect(200);
    expect(assignment.body.data.agents).toEqual([]);
  });
});

async function createAdmin(email: string, permission: AdminPermission) {
  const admin = await UserModel.create({
    email,
    displayName: "Scoped Admin",
    passwordHash: "hash",
    role: "ADMIN",
    emailVerifiedAt: new Date(),
  });
  await grant(admin._id, permission);
  return admin;
}

async function grant(adminUserId: Types.ObjectId, permission: AdminPermission) {
  return AdminPermissionGrantModel.create({
    adminUserId,
    permission,
    grantedByUserId: adminUserId,
    grantReason: "Focused integration test grant.",
  });
}

function auth(userId: string) {
  const token = signAccessToken({ sub: userId, role: "ADMIN", jti: randomUUID() }, secret, 15);
  return { Authorization: `Bearer ${token}` };
}
