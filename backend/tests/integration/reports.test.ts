import { randomUUID } from "node:crypto";

import bcrypt from "bcryptjs";
import type { UserRole } from "@rental/contracts";
import { Types } from "mongoose";
import { PDFParse } from "pdf-parse";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../src/app";
import { AgentProfileModel } from "../../src/models/AgentProfile";
import { AuditLogModel } from "../../src/models/AuditLog";
import { CommissionLedgerModel } from "../../src/models/CommissionLedger";
import { DealModel } from "../../src/models/Deal";
import { PlatformControlModel } from "../../src/models/PlatformControl";
import { PropertyModel } from "../../src/models/Property";
import { UserModel } from "../../src/models/User";
import { VisitRequestModel } from "../../src/models/VisitRequest";
import { signAccessToken } from "../../src/utils/tokens";
import { clearTestCollections, startTestDatabase, stopTestDatabase } from "../helpers/database";

const BASE = "/api/v1/super-admin/reports";
const secret = "test-access-token-secret-that-is-long-enough-for-hmac-sha256";
const superAdminPassword = "SuperAdminPassword123!";
const rangeQuery = "kind=CUSTOM&startDate=2024-06-01&endDate=2024-06-30&timezone=Asia%2FDhaka";
const inRange = new Date("2024-06-15T06:00:00.000Z");

function bearerFor(id: string, role: UserRole) {
  return { Authorization: `Bearer ${signAccessToken({ sub: id, role, jti: randomUUID() }, secret, 15)}` };
}

async function createUser(role: UserRole, email: string, createdAt?: Date) {
  const user = await UserModel.create({
    email,
    displayName: email.split("@")[0] ?? "User",
    passwordHash: "hash",
    role,
    emailVerifiedAt: new Date(),
  });
  if (createdAt) await UserModel.collection.updateOne({ _id: user._id }, { $set: { createdAt } });
  return user;
}

async function loggedInSuperAdmin() {
  const user = await UserModel.create({
    email: `super-admin-${randomUUID()}@example.com`,
    displayName: "Super Admin",
    passwordHash: await bcrypt.hash(superAdminPassword, 12),
    role: "SUPER_ADMIN",
    emailVerifiedAt: new Date(),
  });
  await PlatformControlModel.create({
    _id: "platform-control",
    superAdminUserId: user._id,
    bootstrapCompletedAt: new Date(),
  });
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: superAdminPassword })
    .expect(200);
  const accessToken = login.body.data.tokens.accessToken as string;
  return { user, accessToken, authorization: { Authorization: `Bearer ${accessToken}` } };
}

async function createProperty(ownerUserId: Types.ObjectId, createdAt?: Date) {
  const property = await PropertyModel.create({
    ownerUserId,
    title: "Report test property",
    description: "A complete and valid test rental property description.",
    rentAmountMinor: 100_000,
    address: "House 12, Road 5, Dhaka",
    location: { type: "Point", coordinates: [90.41, 23.81] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 1,
  });
  if (createdAt) await PropertyModel.collection.updateOne({ _id: property._id }, { $set: { createdAt } });
  return property;
}

async function createDealWithVisit(
  propertyId: Types.ObjectId,
  ownerUserId: Types.ObjectId,
  clientUserId: Types.ObjectId,
  status: "AWAITING_PAYMENT" | "PAYMENT_CONFIRMED",
  createdAt: Date,
) {
  const agent = await AgentProfileModel.create({
    employeeCode: `AGENT-${randomUUID().slice(0, 8)}`,
    displayName: "Report Test Agent",
    phoneEncrypted: "encrypted-phone",
  });
  const visit = await VisitRequestModel.create({
    propertyId,
    ownerUserId,
    clientUserId,
    status: "DEAL_SUCCESSFUL",
    requestedAt: new Date(createdAt.getTime() - 172_800_000),
    scheduledFor: new Date(createdAt.getTime() - 86_400_000),
    dateConfirmedAt: new Date(createdAt.getTime() - 172_800_000),
    assignedAgentProfileId: agent._id,
    agentAssignedAt: new Date(createdAt.getTime() - 86_400_000),
    visitedAt: new Date(createdAt.getTime() - 3_600_000),
    officialOutcome: "DEAL_SUCCESSFUL",
    outcomeRecordedByUserId: ownerUserId,
    outcomeRecordedAt: createdAt,
  });
  const deal = await DealModel.create({
    propertyId,
    ownerUserId,
    clientUserId,
    successfulVisitId: visit._id,
    status,
    currency: "BDT",
    agreedRentAmountMinor: 100_000,
    commissionRuleVersion: 1,
    commissionRateBps: 1_000,
    commissionAmountMinor: 10_000,
    ownerPayoutAmountMinor: 90_000,
  });
  await DealModel.collection.updateOne({ _id: deal._id }, { $set: { createdAt } });
  return { deal, visit, agent };
}

function downloadPdf(url: string, authorization: { Authorization: string }) {
  return request(app)
    .get(url)
    .set(authorization)
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(chunks)));
    })
    .then((response) => ({
      status: response.status,
      headers: response.headers,
      body: response.body as Buffer,
    }));
}

async function pdfText(pdf: Buffer) {
  const parser = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

describe.sequential("Super Admin reports and PDF export (PCR-18)", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      DealModel.createIndexes(),
      VisitRequestModel.createIndexes(),
      CommissionLedgerModel.createIndexes(),
      UserModel.createIndexes(),
    ]);
  });
  afterEach(clearTestCollections);
  afterAll(stopTestDatabase);

  it("rejects unauthenticated and non-Super-Admin access to both routes and serves the Super Admin", async () => {
    await request(app).get(`${BASE}/?reportType=BOOKINGS&${rangeQuery}&page=1&limit=10`).expect(401);
    await request(app).get(`${BASE}/export?reportType=BOOKINGS&${rangeQuery}&format=PDF`).expect(401);

    const admin = await createUser("ADMIN", `admin-${randomUUID()}@example.com`);
    await request(app)
      .get(`${BASE}/?reportType=BOOKINGS&${rangeQuery}&page=1&limit=10`)
      .set(bearerFor(String(admin._id), "ADMIN"))
      .expect(403);

    const { authorization } = await loggedInSuperAdmin();
    await request(app).get(`${BASE}/?reportType=BOOKINGS&${rangeQuery}&page=1&limit=10`).set(authorization).expect(200);
    await request(app)
      .get(`${BASE}/export?reportType=BOOKINGS&${rangeQuery}&format=PDF`)
      .set(authorization)
      .expect(200);
  });

  it("returns the on-screen BOOKINGS report with complete metadata and reuses the analytics drill-down data", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createProperty(owner._id, inRange);
    await createDealWithVisit(property._id, owner._id, client._id, "AWAITING_PAYMENT", inRange);

    const response = await request(app)
      .get(`${BASE}/?reportType=BOOKINGS&${rangeQuery}&page=1&limit=25`)
      .set(authorization)
      .expect(200);

    expect(response.body.data.meta).toMatchObject({
      reportType: "BOOKINGS",
      schemaVersion: 1,
      rowCount: 1,
      currencies: ["BDT"],
      dataAvailableFrom: null,
    });
    expect(response.body.data.meta.generatedAt).toEqual(expect.any(String));
    expect(response.body.data.rows).toHaveLength(1);
    expect(response.body.data.rows[0]).toMatchObject({
      propertyTitle: property.title,
      ownerDisplayName: owner.displayName,
    });
  });

  it("returns a PDF with safe headers and the report's content", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createProperty(owner._id, inRange);
    await createDealWithVisit(property._id, owner._id, client._id, "PAYMENT_CONFIRMED", inRange);

    const response = await downloadPdf(`${BASE}/export?reportType=BOOKINGS&${rangeQuery}&format=PDF`, authorization);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("application/pdf");
    expect(response.headers["content-disposition"]).toBe(
      'attachment; filename="bookings-report-2024-06-01_2024-06-30.pdf"',
    );
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-report-row-count"]).toBe("1");
    expect(response.headers["x-report-schema-version"]).toBe("1");
    expect(Number(response.headers["content-length"])).toBe(response.body.length);
    expect(response.body.subarray(0, 5).toString()).toBe("%PDF-");

    const text = await pdfText(response.body);
    expect(text).toContain("Bookings report");
    expect(text).toContain("1 Jun 2024 – 30 Jun 2024");
    expect(text).toContain(property.title);
    expect(text).toContain(owner.displayName.slice(0, 12)); // long names wrap and end in an ellipsis
    expect(text).toContain("Payment confirmed");
    expect(text).toContain("BDT 1,000.00"); // 100_000 minor units
    expect(text).toContain("Confidential");
  });

  it("prints every report type as a PDF, including one with no records", async () => {
    const { authorization } = await loggedInSuperAdmin();
    for (const [reportType, title] of [
      ["BOOKINGS", "Bookings report"],
      ["VISITS_AND_VIEWS", "Visits and views report"],
      ["REVENUE", "Revenue report"],
      ["CLIENTS_AND_OWNERS", "Clients and Owners report"],
      ["BOOKING_DETAILS", "Booking details report"],
    ] as const) {
      const response = await downloadPdf(
        `${BASE}/export?reportType=${reportType}&${rangeQuery}&format=PDF`,
        authorization,
      );
      expect(response.status, reportType).toBe(200);
      expect(response.body.subarray(0, 5).toString(), reportType).toBe("%PDF-");
      const text = await pdfText(response.body);
      expect(text, reportType).toContain(title);
      expect(text, reportType).toContain("No records for this period.");
    }
  });

  it("prints Bengali names and survives hostile text instead of failing the download", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await UserModel.collection.insertMany(
      [
        "আনাম হোসেন",
        "x".repeat(110),
        "Line one\nLine two\ttabbed \u0007bell 😀 emoji",
        '=HYPERLINK("http://evil.example","click")',
      ].map((displayName, index) => ({
        email: `text-${index}-${randomUUID()}@example.com`,
        displayName,
        passwordHash: "hash",
        role: "CLIENT",
        emailVerifiedAt: new Date(),
        createdAt: inRange,
        updatedAt: inRange,
      })),
    );

    const response = await downloadPdf(
      `${BASE}/export?reportType=CLIENTS_AND_OWNERS&${rangeQuery}&format=PDF`,
      authorization,
    );

    expect(response.status).toBe(200);
    expect(response.headers["x-report-row-count"]).toBe("4");
    const text = await pdfText(response.body);
    expect(text).toContain("আনাম");
    expect(text).toContain("Line one Line two");
    // Printed literally (it may wrap across lines); a PDF never evaluates it.
    expect(text.replace(/\s+/g, "")).toContain('=HYPERLINK("http://evil.example","click")');
  });

  it("no longer offers CSV", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const response = await request(app)
      .get(`${BASE}/export?reportType=BOOKINGS&${rangeQuery}&format=CSV`)
      .set(authorization);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(response.headers["content-type"]).not.toMatch(/csv/);
  });

  it("rejects an export whose true row count exceeds the 10,000-row synchronous limit without truncating", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const overflowDocs = Array.from({ length: 10_001 }, (_, index) => ({
      email: `overflow-${index}-${randomUUID()}@example.com`,
      displayName: `Overflow User ${index}`,
      passwordHash: "hash",
      role: "CLIENT" as const,
      emailVerifiedAt: new Date(),
      createdAt: inRange,
      updatedAt: inRange,
    }));
    await UserModel.collection.insertMany(overflowDocs, { ordered: false });

    const response = await request(app)
      .get(`${BASE}/export?reportType=CLIENTS_AND_OWNERS&${rangeQuery}&format=PDF`)
      .set(authorization)
      .expect(422);

    expect(response.body.error.code).toBe("REPORT_EXPORT_ROW_LIMIT_EXCEEDED");
    expect(response.headers["content-type"]).toMatch(/json/);
  }, 30_000);

  it("audits the actor, report type, range, schema version, and row count — never row contents", async () => {
    const { user, authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createProperty(owner._id, inRange);
    await createDealWithVisit(property._id, owner._id, client._id, "AWAITING_PAYMENT", inRange);

    await request(app)
      .get(`${BASE}/export?reportType=BOOKINGS&${rangeQuery}&format=PDF`)
      .set(authorization)
      .expect(200);

    const entry = await AuditLogModel.findOne({ actorUserId: user._id, action: "SUPER_ADMIN_REPORT_EXPORTED" })
      .select("+ipHash")
      .lean()
      .exec();
    expect(entry).toMatchObject({
      targetType: "Report",
      targetId: "BOOKINGS",
      safeAfter: { reportType: "BOOKINGS", schemaVersion: 1, rowCount: 1 },
    });
    expect(JSON.stringify(entry?.safeAfter)).not.toContain(property.title);
    expect(JSON.stringify(entry?.safeAfter)).not.toContain(owner.displayName);
  });

  it("returns REVENUE rows sourced only from the confirmed commission ledger, reconciled against a direct count", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createProperty(owner._id, inRange);
    await CommissionLedgerModel.create({
      dealId: new Types.ObjectId(),
      paymentId: new Types.ObjectId(),
      propertyId: property._id,
      ownerUserId: owner._id,
      clientUserId: client._id,
      currency: "BDT",
      rentCollectedAmountMinor: 100_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 10_000,
      ownerPayoutAmountMinor: 90_000,
      confirmedAt: inRange,
    });
    await CommissionLedgerModel.create({
      dealId: new Types.ObjectId(),
      paymentId: new Types.ObjectId(),
      propertyId: property._id,
      ownerUserId: owner._id,
      clientUserId: client._id,
      currency: "BDT",
      rentCollectedAmountMinor: 999_000,
      commissionRuleVersion: 1,
      commissionRateBps: 1_000,
      commissionAmountMinor: 99_900,
      ownerPayoutAmountMinor: 899_100,
      confirmedAt: new Date("2024-05-01T06:00:00.000Z"), // outside range
    });

    const response = await request(app)
      .get(`${BASE}/?reportType=REVENUE&${rangeQuery}&page=1&limit=25`)
      .set(authorization)
      .expect(200);

    const directCount = await CommissionLedgerModel.countDocuments({
      confirmedAt: { $gte: new Date("2024-05-31T18:00:00.000Z"), $lte: new Date("2024-06-30T17:59:59.999Z") },
    }).exec();
    expect(response.body.data.meta.rowCount).toBe(directCount);
    expect(response.body.data.rows).toHaveLength(1);
    expect(response.body.data.rows[0].commissionAmountMinor).toBe(10_000);
  });

  it("returns VISITS_AND_VIEWS rows scoped to VisitRequests in range, and BOOKING_DETAILS rows with property/agent detail", async () => {
    const { authorization } = await loggedInSuperAdmin();
    const owner = await createUser("HOUSE_OWNER", `owner-${randomUUID()}@example.com`);
    const client = await createUser("CLIENT", `client-${randomUUID()}@example.com`);
    const property = await createProperty(owner._id, inRange);
    const { agent } = await createDealWithVisit(property._id, owner._id, client._id, "AWAITING_PAYMENT", inRange);

    const visitsResponse = await request(app)
      .get(`${BASE}/?reportType=VISITS_AND_VIEWS&${rangeQuery}&page=1&limit=25`)
      .set(authorization)
      .expect(200);
    expect(visitsResponse.body.data.rows).toHaveLength(1);
    expect(visitsResponse.body.data.rows[0]).toMatchObject({
      propertyTitle: property.title,
      officialOutcome: "DEAL_SUCCESSFUL",
    });

    const detailsResponse = await request(app)
      .get(`${BASE}/?reportType=BOOKING_DETAILS&${rangeQuery}&page=1&limit=25`)
      .set(authorization)
      .expect(200);
    expect(detailsResponse.body.data.rows).toHaveLength(1);
    expect(detailsResponse.body.data.rows[0]).toMatchObject({
      propertyAddress: property.address,
      agentDisplayName: agent.displayName,
    });
  });

  it("rejects a reporting range that has not started yet on both routes", async () => {
    const { authorization } = await loggedInSuperAdmin();
    await request(app)
      .get(`${BASE}/?reportType=BOOKINGS&kind=YEAR&year=2999&timezone=Asia%2FDhaka&page=1&limit=10`)
      .set(authorization)
      .expect(422)
      .expect(({ body }) => expect(body.error.code).toBe("ANALYTICS_RANGE_IN_FUTURE"));
    await request(app)
      .get(`${BASE}/export?reportType=BOOKINGS&kind=YEAR&year=2999&timezone=Asia%2FDhaka&format=PDF`)
      .set(authorization)
      .expect(422)
      .expect(({ body }) => expect(body.error.code).toBe("ANALYTICS_RANGE_IN_FUTURE"));
  });
});
