import { expect, test, type Route } from "@playwright/test";

type BrowserVisitRecord = Omit<
  ReturnType<typeof visitRecord>,
  | "clientAvailability"
  | "ownerAvailability"
  | "scheduledFor"
  | "dateConfirmedAt"
  | "assignedAgentProfileId"
  | "agentAssignedAt"
  | "visitedAt"
  | "officialOutcome"
  | "outcomeRecordedAt"
  | "withdrawnAt"
> & {
  clientAvailability: ReturnType<typeof visitRecord>["clientAvailability"] | null;
  ownerAvailability: ReturnType<typeof visitRecord>["ownerAvailability"] | null;
  scheduledFor: string | null;
  dateConfirmedAt: string | null;
  assignedAgentProfileId: string | null;
  agentAssignedAt: string | null;
  visitedAt: string | null;
  officialOutcome: string | null;
  outcomeRecordedAt: string | null;
  withdrawnAt: string | null;
};

type BrowserOwnerProperty = Omit<
  ReturnType<typeof ownerDraftProperty>,
  "reviewReason" | "termsAcceptedAt" | "reviewedAt" | "archivedAt"
> & {
  reviewReason: string | null;
  termsAcceptedAt: string | null;
  reviewedAt: string | null;
  archivedAt: string | null;
};

test("navigates from the home page to property discovery on desktop and mobile", async ({ page }) => {
  await page.goto("/");

  const desktopNavigation = page.getByRole("navigation", { name: "Public pages" });
  await desktopNavigation.getByRole("link", { name: "Properties" }).click();
  await expect(page).toHaveURL(/\/properties$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation menu" }).click();

  const mobileNavigation = page.getByRole("navigation", { name: "Mobile public pages" });
  await expect(mobileNavigation).toBeVisible();
  await mobileNavigation.getByRole("link", { name: "Properties" }).click();
  await expect(page).toHaveURL(/\/properties$/);
});

test("renders the Figma hero geometry on desktop and preserves mobile readability", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator('[data-figma-node-id="2661:2188"]');
  const content = page.locator('[data-figma-node-id="2661:2195"]');
  const heading = page.getByRole("heading", {
    level: 1,
    name: "We Preserve Values & Create Spaces For Tomorrow",
  });
  const primaryAction = page.getByRole("link", { name: "Explore Apartments" });

  await expect(hero).toHaveCSS("height", "1080px");
  await expect(content).toHaveCSS("left", "100px");
  await expect(content).toHaveCSS("top", "332px");
  await expect(heading).toHaveCSS("font-size", "64px");
  await expect(heading).toHaveCSS("line-height", "70.4px");
  await expect(primaryAction).toHaveCSS("height", "48px");
  await expect(primaryAction).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(hero.locator("img").first()).toHaveJSProperty("naturalWidth", 1920);
  await expect(hero.locator("img").first()).toHaveJSProperty("naturalHeight", 1080);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(heading).toBeVisible();
  await expect(primaryAction).toBeVisible();
  await expect(page.getByRole("link", { name: "Contact Us" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
    .toBe(true);
});

test("opens the matching real property detail from the landing-page preview", async ({ page }) => {
  const property = publicSafetyProperty();
  await page.route("**/api/v1/properties?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          properties: [property],
          nextCursor: null,
          markers: [{ id: property.id, title: property.title, address: property.address, location: property.location }],
          markerMeta: { cap: 500, truncated: false },
        },
      }),
    });
  });
  await page.route(`**/api/v1/properties/${property.id}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property } }),
    });
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 3, name: property.title })).toBeVisible();
  await page.getByRole("link", { name: "View featured home" }).click();
  await expect(page).toHaveURL(new RegExp(`/properties/${property.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: property.title })).toBeVisible();
});

test("renders the Figma-aligned public property discovery screen", async ({ page }) => {
  await page.goto("/properties");

  await expect(
    page.getByRole("heading", { level: 1, name: "A considered place to begin your next chapter." }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Refine your search" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search homes" })).toBeVisible();
  await expect(page.locator("header")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Properties", exact: true }).filter({ visible: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("contains maximum-length property card content at desktop and mobile widths", async ({ page }) => {
  const title = "LongTitle".repeat(17);
  const address = "LongAddress".repeat(45);

  await page.route("https://tile.openstreetmap.org/**", async (route) => {
    await route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/properties?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          properties: [
            {
              id: "property-card-overflow",
              title,
              description: "A detailed approved listing used to verify resilient property card layout.",
              rentAmountMinor: 9_999_999_999_900,
              currency: "BDT",
              address,
              location: { type: "Point", coordinates: [90.4, 23.8] },
              type: "APARTMENT",
              bedrooms: 100,
              bathrooms: 100,
              amenities: [],
              media: [],
              updatedAt: "2026-08-13T00:00:00.000Z",
            },
          ],
          nextCursor: null,
          markers: [
            {
              id: "property-card-overflow",
              title,
              address,
              location: { type: "Point", coordinates: [90.4, 23.8] },
            },
            {
              id: "marker-without-loaded-card",
              title: "Map-only paginated home",
              address: "Dhanmondi, Dhaka",
              location: { type: "Point", coordinates: [90.38, 23.75] },
            },
          ],
          markerMeta: { cap: 500, truncated: false },
        },
      }),
    });
  });

  for (const viewport of [
    { width: 1000, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/properties");
    const card = page.locator("article").filter({ has: page.getByRole("heading", { level: 3, name: title }) });
    await expect(card.getByRole("heading", { level: 3, name: title })).toBeVisible();
    await expect(card.getByText(address)).toBeVisible();
    await expect(page.getByText(/99,999,999,999 per month$/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Explore the current area" })).toBeVisible();
    await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Accessible map property locations" }).getByRole("listitem"),
    ).toHaveCount(2);
    const mapSelection = page.getByRole("button", { name: "Show on map" });
    await mapSelection.click();
    await expect(mapSelection).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      .toBe(true);
  }
});

test("keeps the public map available when the bounded search has no matching listings", async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", async (route) => {
    await route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/properties?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          properties: [],
          nextCursor: null,
          markers: [],
          markerMeta: { cap: 500, truncated: false },
        },
      }),
    });
  });

  await page.goto("/properties");

  await expect(page.getByText("No active homes match these filters yet.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Explore the current area" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("map remains available");
  await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
});

test("lets an approved Owner edit, upload to, save, and submit a draft listing", async ({ page }) => {
  let property = ownerDraftProperty();
  let savedDraftBody: Record<string, unknown> | null = null;

  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: {
            id: "owner-1",
            email: "owner@example.com",
            name: "Verified Owner",
            role: "HOUSE_OWNER",
            status: "ACTIVE",
            emailVerifiedAt: "2026-08-13T00:00:00.000Z",
            verificationStatus: "APPROVED",
            permissions: [],
            createdAt: "2026-08-13T00:00:00.000Z",
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
          tokens: { accessToken: "owner-browser-test-token", expiresAt: "2026-08-13T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/mine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { properties: [property] } }),
    });
  });
  await page.route("**/api/v1/properties/geocode?*", async (route) => {
    expect(new URL(route.request().url()).searchParams.get("address")).toBe("Dhanmondi");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          candidates: [{ displayName: "Dhanmondi, Dhaka, Bangladesh", latitude: 23.7465, longitude: 90.376 }],
        },
      }),
    });
  });
  await page.route("**/api/v1/uploads/signature", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          upload: {
            apiKey: "browser-key",
            cloudName: "browser-cloud",
            folder: "rental-platform/properties/owner-1",
            publicId: "rental-platform/properties/owner-1/new-image",
            timestamp: 1_786_579_200,
            signature: "browser-signature",
            expiresAt: "2026-08-13T01:00:00.000Z",
            uploadUrl: "https://api.cloudinary.com/v1_1/browser-cloud/image/upload",
            allowedFormats: ["jpg", "jpeg", "png", "webp"],
            maxBytes: 10_000_000,
            signedParameters: { allowedFormats: "jpg,jpeg,png,webp" },
          },
        },
      }),
    });
  });
  await page.route("https://api.cloudinary.com/v1_1/browser-cloud/image/upload", async (route) => {
    expect(route.request().method()).toBe("POST");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ public_id: "rental-platform/properties/owner-1/new-image", version: 2 }),
    });
  });
  await page.route("**/api/v1/uploads/verify", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      publicId: "rental-platform/properties/owner-1/new-image",
      version: 2,
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          asset: {
            publicId: "rental-platform/properties/owner-1/new-image",
            version: 2,
            secureUrl: "https://example.com/new-property.jpg",
            format: "jpg",
            width: 1200,
            height: 800,
            bytes: 12_000,
          },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/property-owner-1", async (route) => {
    expect(route.request().method()).toBe("PATCH");
    savedDraftBody = route.request().postDataJSON() as Record<string, unknown>;
    property = { ...property, title: "Updated owner apartment", media: [...property.media, newOwnerMedia()] };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property } }),
    });
  });
  await page.route("**/api/v1/properties/property-owner-1/submit", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ termsAccepted: true });
    property = { ...property, status: "PENDING_REVIEW" };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Owner123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "My Properties" }).filter({ visible: true }).click();

  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { name: "Edit listing" })).toBeVisible();
  await page.getByLabel("Property title").fill("Updated owner apartment");
  await page.getByLabel("Search address").fill("Dhanmondi");
  await page.getByRole("button", { name: "Dhanmondi, Dhaka, Bangladesh" }).click();
  await page.getByRole("button", { name: "Show advanced coordinates" }).click();
  await page.getByLabel("Longitude").fill("90.377");
  await page.getByLabel("Latitude").fill("23.747");
  await page.getByRole("button", { name: "Confirm address and pin" }).click();
  await expect(page.getByRole("button", { name: "Location confirmed" })).toBeDisabled();
  await page.locator('input[type="file"]').setInputFiles({
    name: "supported-property.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("browser-owned-test-image"),
  });
  await expect(page.getByText("2 images verified", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(page.getByRole("heading", { name: "Updated owner apartment" })).toBeVisible();
  expect(savedDraftBody).toMatchObject({
    title: "Updated owner apartment",
    address: "Dhanmondi, Dhaka, Bangladesh",
    location: { type: "Point", coordinates: [90.377, 23.747] },
    media: [
      { publicId: "rental-platform/properties/owner-1/existing-image", version: 1 },
      { publicId: "rental-platform/properties/owner-1/new-image", version: 2 },
    ],
  });
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("PENDING REVIEW")).toBeVisible();
});

test("explains active edit restrictions and restores an Owner archive as a private draft", async ({ page }) => {
  let property: BrowserOwnerProperty = {
    ...ownerDraftProperty(),
    title: "Approved owner apartment",
    status: "ACTIVE",
    reviewedAt: "2026-08-13T00:00:00.000Z",
  };
  let archiveRequests = 0;

  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: {
            id: "owner-1",
            email: "owner@example.com",
            name: "Verified Owner",
            role: "HOUSE_OWNER",
            status: "ACTIVE",
            emailVerifiedAt: "2026-08-13T00:00:00.000Z",
            verificationStatus: "APPROVED",
            permissions: [],
            createdAt: "2026-08-13T00:00:00.000Z",
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
          tokens: { accessToken: "owner-browser-test-token", expiresAt: "2026-08-13T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/mine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { properties: [property] } }),
    });
  });
  await page.route("**/api/v1/properties/property-owner-1/archive", async (route) => {
    expect(route.request().method()).toBe("POST");
    archiveRequests += 1;
    property = { ...property, status: "ARCHIVED", archivedAt: "2026-08-14T00:00:00.000Z" };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property } }),
    });
  });
  await page.route("**/api/v1/properties/property-owner-1/restore", async (route) => {
    expect(route.request().method()).toBe("POST");
    property = {
      ...property,
      status: "DRAFT",
      archivedAt: null,
      termsAcceptedAt: null,
      reviewedAt: null,
      reviewReason: null,
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Owner123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "My Properties" }).filter({ visible: true }).click();

  await expect(page.getByText(/Editing is locked to preserve the reviewed public record/)).toBeVisible();
  await expect(page.getByRole("button", { name: `Edit ${property.title}` })).toHaveCount(0);
  await page.getByRole("button", { name: `Archive ${property.title}` }).click();

  const dialog = page.getByRole("alertdialog", { name: `Archive “${property.title}”?` });
  await expect(dialog).toContainText("restore it later as a private draft");
  await expect(dialog.getByRole("button", { name: "Keep listing" })).toBeFocused();
  await dialog.getByRole("button", { name: "Archive listing" }).click();

  await expect(page.getByText("ARCHIVED", { exact: true })).toBeVisible();
  await expect(page.getByText(/was archived and removed from public discovery/)).toBeVisible();
  await expect(page.getByRole("button", { name: `Archive ${property.title}` })).toHaveCount(0);
  expect(archiveRequests).toBe(1);

  await page.getByRole("button", { name: `Restore ${property.title} as draft` }).click();
  const restoreDialog = page.getByRole("alertdialog", { name: `Restore “${property.title}”?` });
  await expect(restoreDialog).toContainText("stay hidden until you edit it, submit it");
  await restoreDialog.getByRole("button", { name: "Restore as draft" }).click();

  await expect(page.getByText("DRAFT", { exact: true })).toBeVisible();
  await expect(page.getByText(/was restored as a private draft/)).toBeVisible();
  await expect(page.getByRole("button", { name: `Edit ${property.title}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Submit ${property.title} for review` })).toBeVisible();
});

test("lets an authorized Admin approve a submitted listing from the property queue", async ({ page }) => {
  let reviewed = false;
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: {
            id: "admin-1",
            email: "admin@rental.local",
            name: "System Admin",
            role: "ADMIN",
            status: "ACTIVE",
            emailVerifiedAt: "2026-08-13T00:00:00.000Z",
            verificationStatus: "APPROVED",
            permissions: ["LISTING_MANAGEMENT"],
            createdAt: "2026-08-13T00:00:00.000Z",
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
          tokens: { accessToken: "browser-test-token", expiresAt: "2026-08-13T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/review-queue", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { properties: reviewed ? [] : [reviewQueueProperty()] } }),
    });
  });
  await page.route("**/api/v1/properties/property-review-1/review", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ action: "APPROVE" });
    reviewed = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property: { ...reviewQueueProperty(), status: "ACTIVE" } } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@rental.local");
  await page.getByLabel("Password", { exact: true }).fill("Admin123!");
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole("link", { name: "Property Review" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/admin\/apartments$/);
  await page.getByRole("button", { name: "Review Browser acceptance apartment" }).click();
  await page.getByRole("button", { name: "Approve & publish" }).click();

  await expect(page.getByRole("status")).toContainText("Listing approved and published successfully.");
  await expect(page.getByRole("heading", { name: "No listings are waiting." })).toBeVisible();
});

test("keeps fraud flagging and final property disposition separated end to end", async ({ page }) => {
  let flagged = false;
  let signedIn = false;
  let currentRole: "ADMIN" | "SUPER_ADMIN" = "ADMIN";
  const active = { ...reviewQueueProperty(), id: "property-safety-1", status: "ACTIVE" };
  const flaggedItem = {
    ...active,
    status: "FLAGGED",
    flagContext: {
      reason: "The listing images appear to show a different address.",
      flaggedAt: "2026-09-04T00:00:00.000Z",
      flaggedBy: { id: "admin-browser-1", name: "Fraud Reviewer", email: "admin@example.com" },
    },
  };

  await page.route("https://tile.openstreetmap.org/**", async (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/auth/refresh", async (route) => {
    if (signedIn) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            user: browserUser(currentRole, currentRole === "ADMIN" ? ["FRAUD_MODERATION"] : []),
            tokens: {
              accessToken: `${currentRole.toLowerCase()}-restored-token`,
              expiresAt: "2030-09-01T01:00:00.000Z",
            },
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    const email = String(route.request().postDataJSON().email);
    currentRole = email.startsWith("super") ? "SUPER_ADMIN" : "ADMIN";
    signedIn = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser(currentRole, currentRole === "ADMIN" ? ["FRAUD_MODERATION"] : []),
          tokens: { accessToken: `${currentRole.toLowerCase()}-safety-token`, expiresAt: "2030-09-01T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    signedIn = false;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: {} }) });
  });
  await page.route("**/api/v1/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { role: currentRole, metrics: [], recentNotifications: [] } }),
    });
  });
  await page.route("**/api/v1/properties/fraud-inventory", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { properties: flagged ? [] : [active] } }),
    });
  });
  await page.route("**/api/v1/properties/flagged-queue?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          properties: flagged ? [flaggedItem] : [],
          pagination: { page: 1, limit: 25, total: flagged ? 1 : 0 },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/property-safety-1/flag", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ reason: "Images conflict with the advertised address." });
    flagged = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property: flaggedItem } }),
    });
  });
  await page.route("**/api/v1/properties/property-safety-1/flagged-resolution", async (route) => {
    expect(currentRole).toBe("SUPER_ADMIN");
    expect(route.request().postDataJSON()).toEqual({
      action: "RESTORE",
      reason: "Evidence confirms the listing and address are legitimate.",
    });
    flagged = false;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property: active } }),
    });
  });
  await page.route("**/api/v1/properties?*", async (route) => {
    const property = publicSafetyProperty();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          properties: flagged ? [] : [property],
          nextCursor: null,
          markers: flagged
            ? []
            : [{ id: property.id, title: property.title, address: property.address, location: property.location }],
          markerMeta: { cap: 500, truncated: false },
        },
      }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Admin123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Property Safety" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Review safety" }).click();
  await page.getByLabel("Safety-review reason").fill("Images conflict with the advertised address.");
  await page.getByRole("button", { name: "Hide and flag property" }).click();
  await expect(page.getByRole("status")).toContainText("hidden from public discovery");

  await page.goto("/properties");
  await expect(page.getByRole("heading", { name: active.title })).toHaveCount(0);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Logout" }).filter({ visible: true }).click();

  await page.goto("/login");
  await page.getByLabel("Email").fill("super@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Super123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Property Safety" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Final review" }).click();
  await expect(page.getByText(/listing images appear to show a different address/i)).toBeVisible();
  await page.getByLabel("Final-decision reason").fill("Evidence confirms the listing and address are legitimate.");
  await page.getByRole("button", { name: "Restore publicly" }).click();
  await expect(page.getByRole("status")).toContainText("public again");

  await page.goto("/properties");
  await expect(page.getByRole("heading", { name: active.title })).toBeVisible();
});

test("persists a safe display-name edit across logout and a new login", async ({ page }) => {
  let signedIn = false;
  let name = "Original Browser Name";
  let updatedAt = "2026-09-04T00:00:00.000Z";
  const user = () => ({ ...browserUser("CLIENT", []), name, updatedAt });

  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: signedIn ? 200 : 401,
      contentType: "application/json",
      body: JSON.stringify(
        signedIn
          ? {
              data: {
                user: user(),
                tokens: { accessToken: "profile-refresh-token", expiresAt: "2030-09-01T01:00:00.000Z" },
              },
            }
          : { error: { code: "SESSION_INVALID", message: "No session." } },
      ),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    signedIn = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { user: user(), tokens: { accessToken: "profile-login-token", expiresAt: "2030-09-01T01:00:00.000Z" } },
      }),
    });
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: user() }) });
  });
  await page.route("**/api/v1/auth/profile", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      displayName: "Persisted Browser Name",
      expectedUpdatedAt: updatedAt,
    });
    name = "Persisted Browser Name";
    updatedAt = "2026-09-04T00:05:00.000Z";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: user() }) });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    signedIn = false;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: {} }) });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("client@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Client123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Profile" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Edit display name" }).click();
  await page.getByRole("textbox", { name: "Display name" }).fill("Persisted Browser Name");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status")).toContainText("updated");
  await expect(page.getByRole("heading", { name: "Persisted Browser Name" })).toBeVisible();

  await page.getByRole("button", { name: "Logout" }).filter({ visible: true }).click();
  await page.goto("/login");
  await page.getByLabel("Email").fill("client@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Client123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Profile" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Persisted Browser Name" })).toBeVisible();
});

test("contains maximum-length Admin property review text at desktop and mobile widths", async ({ page }) => {
  const title = "LongReviewTitle".repeat(12);
  const description = "LongReviewDescription".repeat(250);
  const address = "LongReviewAddress".repeat(30);
  const ownerName = "LongReviewOwner".repeat(12);
  const ownerEmail = `${"longreviewemail".repeat(18)}@example.com`;
  const property = {
    ...reviewQueueProperty(),
    title,
    description,
    address,
    owner: { id: "owner-1", name: ownerName, email: ownerEmail },
  };

  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: {
            id: "admin-1",
            email: "admin@rental.local",
            name: "System Admin",
            role: "ADMIN",
            status: "ACTIVE",
            emailVerifiedAt: "2026-08-13T00:00:00.000Z",
            verificationStatus: "APPROVED",
            permissions: ["LISTING_MANAGEMENT"],
            createdAt: "2026-08-13T00:00:00.000Z",
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
          tokens: { accessToken: "browser-test-token", expiresAt: "2026-08-13T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/review-queue", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { properties: [property] } }),
    });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@rental.local");
  await page.getByLabel("Password", { exact: true }).fill("Admin123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Property Review" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: `Review ${title}` }).click();

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByText(description)).toBeVisible();
    await expect(page.getByText(address)).toBeVisible();
    await expect(page.getByText(`Submitted by ${ownerName} · ${ownerEmail}`)).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      .toBe(true);
  }
});

test("renders only an API-approved public property detail", async ({ page }) => {
  await page.route("**/api/v1/properties/property-public-1", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          property: {
            id: "property-public-1",
            title: "Approved public apartment",
            description: "A detailed public listing that has completed authorized moderation.",
            rentAmountMinor: 125_000,
            currency: "BDT",
            address: "Dhanmondi, Dhaka",
            location: { type: "Point", coordinates: [90.4, 23.8] },
            type: "APARTMENT",
            bedrooms: 2,
            bathrooms: 2,
            amenities: ["Lift"],
            media: [],
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
        },
      }),
    });
  });

  await page.goto("/properties/property-public-1");
  await expect(page.getByRole("heading", { level: 1, name: "Approved public apartment" })).toBeVisible();
  await expect(page.getByText("Dhanmondi, Dhaka")).toBeVisible();
});

test("contains long unbroken property content at desktop and mobile widths", async ({ page }) => {
  const title = "LongTitle".repeat(17);
  const address = "LongAddress".repeat(45);
  const description = "LongDescription".repeat(300);
  const amenity = "LongAmenity".repeat(9);

  await page.route("**/api/v1/properties/property-overflow", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          property: {
            id: "property-overflow",
            title,
            description,
            rentAmountMinor: 125_000,
            currency: "BDT",
            address,
            location: { type: "Point", coordinates: [90.4, 23.8] },
            type: "APARTMENT",
            bedrooms: 2,
            bathrooms: 2,
            amenities: [amenity],
            media: [],
            updatedAt: "2026-08-13T00:00:00.000Z",
          },
        },
      }),
    });
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/properties/property-overflow");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(address)).toBeVisible();
    await expect(page.getByText(description)).toBeVisible();
    await expect(page.getByText(`• ${amenity}`)).toBeVisible();

    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      .toBe(true);
  }
});

test("lets a verified Client request and track a mediated property visit", async ({ page }) => {
  let visit: Record<string, unknown> | null = null;
  let signedIn = false;
  await page.route("**/api/v1/auth/refresh", async (route) => {
    if (signedIn) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            user: browserUser("CLIENT", []),
            tokens: { accessToken: "restored-client-browser-token", expiresAt: "2030-09-01T01:00:00.000Z" },
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    signedIn = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser("CLIENT", []),
          tokens: { accessToken: "client-browser-token", expiresAt: "2030-09-01T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/properties/property-visit-1", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { property: publicVisitProperty() } }),
    });
  });
  await page.route("**/api/v1/visits/mine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { visits: visit ? [visit] : [] } }),
    });
  });
  await page.route("**/api/v1/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          role: "CLIENT",
          metrics: [
            { key: "MY_ACTIVE_VISITS", value: visit ? 1 : 0 },
            { key: "UNREAD_NOTIFICATIONS", value: 0 },
          ],
          recentNotifications: [],
        },
      }),
    });
  });
  await page.route(/\/api\/v1\/visits$/, async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ propertyId: "property-visit-1" });
    visit = visitRecord("PENDING");
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ data: { visit } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("client@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Client123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.goto("/properties/property-visit-1");

  await expect(page.getByText("Available", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Request a mediated visit" }).click();
  await expect(page.getByText("Visit request submitted.")).toBeVisible();
  await page.getByRole("link", { name: "Track it in My Visits" }).click();

  await expect(page).toHaveURL(/\/my-visits$/);
  await expect(page.getByText("pending", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Withdraw request" })).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).filter({ visible: true }).click();
  await expect(page.getByRole("link", { name: /1 Active visits/ })).toBeVisible();
  await expect(page.getByText(/Revenue|Leads|Saved Properties|Searches This Week/)).toHaveCount(0);
});

test("lets an authenticated recipient review and mark a rental notification read", async ({ page }) => {
  let readAt: string | null = null;
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser("CLIENT", []),
          tokens: { accessToken: "client-notification-token", expiresAt: "2030-09-01T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/notifications/mine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          unreadCount: readAt ? 0 : 1,
          notifications: [
            {
              id: "notification-browser-1",
              recipientId: "client-browser-1",
              type: "VISIT",
              title: "Visit date confirmed",
              body: "Staff confirmed your mediated property visit.",
              route: "/my-visits",
              readAt,
              createdAt: "2030-09-01T08:05:00.000Z",
            },
          ],
        },
      }),
    });
  });
  await page.route("**/api/v1/notifications/notification-browser-1/read", async (route) => {
    expect(route.request().method()).toBe("POST");
    readAt = "2030-09-01T08:06:00.000Z";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { notification: { id: "notification-browser-1", readAt } } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("client@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Client123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Notifications" }).filter({ visible: true }).click();

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByText("1 unread notification")).toBeVisible();
  await page.getByRole("button", { name: "Mark Visit date confirmed as read" }).click();
  await expect(page.getByText("0 unread notifications")).toBeVisible();
  await expect(page.getByText("Read", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Profile" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "Verified Client" })).toBeVisible();
  await expect(page.getByText("client@example.com")).toBeVisible();
});

test("keeps an authorized Admin signed in through the full mediated visit operation", async ({ page }) => {
  let visit: BrowserVisitRecord = visitRecord("PENDING");
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser("ADMIN", ["VISIT_COORDINATION", "AGENT_ASSIGNMENT", "DEAL_FINALIZATION"]),
          tokens: { accessToken: "admin-browser-token", expiresAt: "2030-09-01T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/visits/staff", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { visits: [visit] } }),
    });
  });
  await page.route("**/api/v1/visits/assignable-agents", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          agents: [
            { id: "agent-profile-1", employeeCode: "AG-001", displayName: "Field Agent" },
            { id: "agent-profile-2", employeeCode: "AG-002", displayName: "Backup Agent" },
          ],
        },
      }),
    });
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/confirm-date", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      scheduledFor: "2030-09-05T10:30:00.000Z",
      expectedAvailabilityRevision: 1,
      reason: "Participants confirmed availability.",
    });
    visit = {
      ...visit,
      status: "DATE_CONFIRMED",
      scheduledFor: route.request().postDataJSON().scheduledFor,
      dateConfirmedAt: "2030-09-01T08:05:00.000Z",
    };
    await fulfillVisit(route, visit);
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/assign-agent", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      agentProfileId: "agent-profile-1",
      expectedAssignmentRevision: 0,
      reason: "Assigned within the service area.",
    });
    visit = { ...visit, status: "AGENT_ASSIGNED", assignedAgentProfileId: "agent-profile-1", assignmentRevision: 1 };
    await fulfillVisit(route, visit);
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/reassign-agent", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      agentProfileId: "agent-profile-2",
      expectedAssignmentRevision: 1,
      reason: "Original Agent became unavailable.",
    });
    visit = { ...visit, assignedAgentProfileId: "agent-profile-2", assignmentRevision: 2 };
    await fulfillVisit(route, visit);
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/mark-visited", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ reason: "Agent confirmed attendance." });
    visit = { ...visit, status: "VISITED", visitedAt: "2030-09-05T11:00:00.000Z" };
    await fulfillVisit(route, visit);
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/outcome", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      outcome: "DEAL_SUCCESSFUL",
      reason: "Participants accepted the official terms.",
      agreedRentAmountMinor: 125_000,
      advanceAmountMinor: 250_000,
    });
    visit = { ...visit, status: "DEAL_SUCCESSFUL", officialOutcome: "DEAL_SUCCESSFUL" };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { visit, deal: { id: "deal-browser-1", status: "AWAITING_PAYMENT" } } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Admin123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Visit Operations" }).filter({ visible: true }).click();

  await page.getByRole("button", { name: "Confirm date" }).click();
  await page.locator('button[aria-pressed="false"]').first().click();
  await page.getByLabel("Audit reason").fill("Participants confirmed availability.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Assign Agent" })).toBeVisible();

  await page.getByRole("button", { name: "Assign Agent" }).click();
  await page.getByLabel("Available Agent").selectOption("agent-profile-1");
  await page.getByLabel("Audit reason").fill("Assigned within the service area.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mark visited" })).toBeVisible();

  await page.getByRole("button", { name: "Reassign Agent" }).click();
  await page.getByLabel("Available Agent").selectOption("agent-profile-2");
  await page.getByLabel("Audit reason").fill("Original Agent became unavailable.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mark visited" })).toBeVisible();

  await page.getByRole("button", { name: "Mark visited" }).click();
  await page.getByLabel("Audit reason").fill("Agent confirmed attendance.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Successful Deal" })).toBeVisible();

  await page.getByRole("button", { name: "Successful Deal" }).click();
  await page.getByLabel("Agreed rent (BDT)").fill("1250");
  await page.getByLabel("Advance (BDT)").fill("2500");
  await page.getByLabel("Audit reason").fill("Participants accepted the official terms.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();

  await expect(page).toHaveURL(/\/admin\/visits$/);
  await expect(page.getByRole("region", { name: "Visit operations queue" }).getByText("deal successful")).toBeVisible();
  await expect(page.getByText("No further operational action.")).toBeVisible();
});

test("collects bilateral availability before staff confirms the exact mutual instant", async ({ page }) => {
  let activeRole: "CLIENT" | "HOUSE_OWNER" | "ADMIN" = "CLIENT";
  let visit: BrowserVisitRecord = {
    ...visitRecord("PENDING"),
    clientAvailability: null,
    ownerAvailability: null,
    availabilityRevision: 0,
    availabilityCandidates: [],
  };
  const firstStart = roundedFutureDate(48);
  const firstEnd = new Date(firstStart.getTime() + 2 * 3_600_000);
  const secondStart = roundedFutureDate(72);
  const secondEnd = new Date(secondStart.getTime() + 2 * 3_600_000);

  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    const email = String(route.request().postDataJSON().email);
    activeRole = email.startsWith("owner") ? "HOUSE_OWNER" : email.startsWith("admin") ? "ADMIN" : "CLIENT";
    const permissions = activeRole === "ADMIN" ? ["VISIT_COORDINATION"] : [];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser(activeRole, permissions),
          tokens: {
            accessToken: `${activeRole.toLowerCase()}-availability-token`,
            expiresAt: "2099-01-01T00:00:00.000Z",
          },
        },
      }),
    });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: null }) });
  });
  await page.route("**/api/v1/visits/mine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { visits: [visit] } }),
    });
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/availability", async (route) => {
    const payload = route.request().postDataJSON() as {
      timezone: string;
      windows: Array<{ startAt: string; endAt: string }>;
      expectedRevision: number;
    };
    expect(payload.expectedRevision).toBe(visit.availabilityRevision);
    const availability = { timezone: payload.timezone, windows: payload.windows, updatedAt: new Date().toISOString() };
    visit = {
      ...visit,
      ...(activeRole === "CLIENT" ? { clientAvailability: availability } : { ownerAvailability: availability }),
      availabilityRevision: visit.availabilityRevision + 1,
    };
    if (visit.clientAvailability && visit.ownerAvailability) {
      visit = {
        ...visit,
        availabilityCandidates: [
          {
            startAt: visit.ownerAvailability.windows[0]!.startAt,
            endAt: new Date(
              new Date(visit.ownerAvailability.windows[0]!.startAt).getTime() + 30 * 60 * 1000,
            ).toISOString(),
          },
        ],
      };
    }
    await fulfillVisit(route, visit);
  });
  await page.route("**/api/v1/visits/staff", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { visits: [visit] } }),
    });
  });
  await page.route("**/api/v1/visits/assignable-agents", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { agents: [] } }),
    });
  });
  await page.route("**/api/v1/visits/visit-browser-12345678/confirm-date", async (route) => {
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({
      scheduledFor: visit.availabilityCandidates[0]!.startAt,
      expectedAvailabilityRevision: visit.availabilityRevision,
    });
    visit = { ...visit, status: "DATE_CONFIRMED", scheduledFor: payload.scheduledFor };
    await fulfillVisit(route, visit);
  });

  const signIn = async (email: string, navigationLabel: string) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("ValidPass123!");
    await page.getByRole("button", { name: "Login" }).click();
    await page.getByRole("link", { name: navigationLabel }).filter({ visible: true }).click();
  };
  const fillAvailability = async () => {
    await page.getByLabel("Window 1 start").fill(toLocalDateTimeInput(firstStart));
    await page.getByLabel("Window 1 end").fill(toLocalDateTimeInput(firstEnd));
    await page.getByLabel("Window 2 start").fill(toLocalDateTimeInput(secondStart));
    await page.getByLabel("Window 2 end").fill(toLocalDateTimeInput(secondEnd));
  };

  await signIn("client@example.com", "My Visits");
  await fillAvailability();
  await page.getByRole("button", { name: "Submit availability" }).click();
  await expect(page.getByText("2 windows submitted")).toBeVisible();
  await page.getByRole("button", { name: "Logout" }).filter({ visible: true }).click();

  await signIn("owner@example.com", "Property Visits");
  await fillAvailability();
  await page.getByRole("button", { name: "Submit availability" }).click();
  await expect(page.getByText(/mutual slot.*found/)).toBeVisible();
  await page.getByRole("button", { name: "Logout" }).filter({ visible: true }).click();

  await signIn("admin@example.com", "Visit Operations");
  await page.getByRole("button", { name: "Confirm date" }).click();
  await page.locator('button[aria-pressed="false"]').first().click();
  await page.getByLabel("Audit reason").fill("Both participants submitted this exact overlap.");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("region", { name: "Visit operations queue" }).getByText("date confirmed")).toBeVisible();
});

test("creates and maintains a complete non-login Agent from the scoped directory", async ({ page }) => {
  let agents: Record<string, unknown>[] = [];
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "SESSION_INVALID", message: "No session." } }),
    });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          user: browserUser("ADMIN", ["AGENT_MANAGEMENT"]),
          tokens: { accessToken: "agent-manager-token", expiresAt: "2030-09-01T01:00:00.000Z" },
        },
      }),
    });
  });
  await page.route("**/api/v1/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { role: "ADMIN", metrics: [], recentNotifications: [] } }),
    });
  });
  await page.route(/\/api\/v1\/agent-management$/, async (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        displayName: "Browser Field Agent",
        email: "browser-agent@example.com",
        phone: "+8801712345678",
        whatsappPhone: "+8801812345678",
        reason: "Add verified field coverage.",
      });
      agents = [
        {
          id: "agent-browser-1",
          employeeCode: "AGT-ABCDEF123456",
          displayName: "Browser Field Agent",
          email: "browser-agent@example.com",
          phone: "+8801712345678",
          whatsappPhone: "+8801812345678",
          complete: true,
          status: "ACTIVE",
          available: true,
          revision: 0,
          createdAt: "2026-09-05T00:00:00.000Z",
          updatedAt: "2026-09-05T00:00:00.000Z",
        },
      ];
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ data: { agent: agents[0] } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { agents } }),
    });
  });
  await page.route("**/api/v1/agent-management/agent-browser-1", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      status: "SUSPENDED",
      available: false,
      expectedRevision: 0,
      reason: "Temporary operational leave.",
    });
    agents = [{ ...agents[0], status: "SUSPENDED", available: false, revision: 1 }];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { agent: agents[0] } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("manager@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Admin123!");
  await page.getByRole("button", { name: "Login" }).click();
  await page.getByRole("link", { name: "Agent Directory" }).filter({ visible: true }).click();

  await page.getByLabel("Full name").fill("Browser Field Agent");
  await page.getByLabel("Email").fill("browser-agent@example.com");
  await page.getByLabel("Phone (E.164)").fill("+8801712345678");
  await page.getByLabel("WhatsApp (E.164)").fill("+8801812345678");
  await page.getByLabel("Operational reason").fill("Add verified field coverage.");
  await page.getByRole("button", { name: "Create Agent" }).click();

  await expect(page.getByText("AGT-ABCDEF123456")).toBeVisible();
  await page.getByLabel("Status").selectOption("SUSPENDED");
  await expect(page.getByLabel("Available for assignment")).toBeDisabled();
  await page.getByLabel("Reason for change").fill("Temporary operational leave.");
  await page.getByRole("button", { name: "Save Agent profile" }).click();
  await expect(page.getByRole("status")).toContainText("updated");
});

test("serves the backend health contract", async ({ request }) => {
  const apiBaseUrl = process.env.E2E_API_BASE_URL ?? `http://127.0.0.1:${process.env.E2E_BACKEND_PORT ?? "4174"}`;
  const response = await request.get(`${apiBaseUrl}/api/v1/health`);

  expect(response.ok()).toBe(true);
  await expect(response.json()).resolves.toMatchObject({
    data: {
      application: "Rental Platform",
      service: "api",
      status: "ok",
    },
  });
});

function browserUser(role: "CLIENT" | "HOUSE_OWNER" | "ADMIN" | "SUPER_ADMIN", permissions: string[]) {
  return {
    id: `${role.toLowerCase()}-browser-1`,
    email: `${role.toLowerCase()}@example.com`,
    name:
      role === "CLIENT"
        ? "Verified Client"
        : role === "HOUSE_OWNER"
          ? "Verified Owner"
          : role === "SUPER_ADMIN"
            ? "Super Admin"
            : "Visit Coordinator",
    role,
    status: "ACTIVE",
    emailVerifiedAt: "2026-09-01T00:00:00.000Z",
    verificationStatus: "APPROVED",
    permissions,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

function roundedFutureDate(offsetHours: number) {
  const date = new Date(Date.now() + offsetHours * 3_600_000);
  date.setMinutes(0, 0, 0);
  return date;
}

function toLocalDateTimeInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function publicSafetyProperty() {
  return {
    id: "property-safety-1",
    availability: "AVAILABLE",
    title: "Browser acceptance apartment",
    description: "A detailed property submitted for browser-level authorized moderation.",
    rentAmountMinor: 125_000,
    currency: "BDT",
    address: "Dhanmondi, Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Lift"],
    media: [],
    updatedAt: "2026-09-04T00:00:00.000Z",
  };
}

function publicVisitProperty() {
  return {
    id: "property-visit-1",
    availability: "AVAILABLE",
    title: "Mediated visit apartment",
    description: "An approved public apartment available through the mediated visit workflow.",
    rentAmountMinor: 125_000,
    currency: "BDT",
    address: "Dhanmondi, Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Lift"],
    media: [],
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

function visitRecord(status: string) {
  return {
    id: "visit-browser-12345678",
    propertyId: "property-visit-1",
    ownerId: "owner-browser-1",
    clientId: "client-browser-1",
    status,
    requestedAt: "2026-09-01T08:00:00.000Z",
    scheduledFor: null,
    dateConfirmedAt: null,
    clientAvailability: {
      timezone: "Asia/Dhaka",
      windows: [{ startAt: "2030-09-05T10:00:00.000Z", endAt: "2030-09-05T12:00:00.000Z" }],
      updatedAt: "2026-09-01T08:05:00.000Z",
    },
    ownerAvailability: {
      timezone: "Asia/Dhaka",
      windows: [{ startAt: "2030-09-05T10:30:00.000Z", endAt: "2030-09-05T12:30:00.000Z" }],
      updatedAt: "2026-09-01T08:06:00.000Z",
    },
    availabilityRevision: 1,
    assignmentRevision: 0,
    availabilityCandidates: [{ startAt: "2030-09-05T10:30:00.000Z", endAt: "2030-09-05T11:00:00.000Z" }],
    availabilityCandidateMeta: { cap: 500, truncated: false, slotMinutes: 30 },
    assignedAgentProfileId: null,
    agentAssignedAt: null,
    visitedAt: null,
    officialOutcome: null,
    outcomeRecordedAt: null,
    withdrawnAt: null,
    createdAt: "2026-09-01T08:00:00.000Z",
    updatedAt: "2026-09-01T08:00:00.000Z",
  };
}

async function fulfillVisit(route: Route, visit: Record<string, unknown>) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data: { visit } }),
  });
}

function reviewQueueProperty() {
  return {
    id: "property-review-1",
    ownerUserId: "owner-1",
    owner: { id: "owner-1", name: "Verified Owner", email: "owner@example.com" },
    title: "Browser acceptance apartment",
    description: "A detailed property submitted for browser-level authorized moderation.",
    rentAmountMinor: 125_000,
    currency: "BDT",
    address: "Dhanmondi, Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Lift"],
    media: [],
    status: "PENDING_REVIEW",
    reviewReason: null,
    termsAcceptedAt: "2026-08-13T00:00:00.000Z",
    reviewedAt: null,
    archivedAt: null,
    createdAt: "2026-08-13T00:00:00.000Z",
    updatedAt: "2026-08-13T00:00:00.000Z",
  };
}

function newOwnerMedia() {
  return {
    publicId: "rental-platform/properties/owner-1/new-image",
    secureUrl: "https://example.com/new-property.jpg",
    version: 2,
    format: "jpg",
    width: 1200,
    height: 800,
    bytes: 12_000,
  };
}

function ownerDraftProperty() {
  return {
    id: "property-owner-1",
    ownerUserId: "owner-1",
    title: "Owner draft apartment",
    description: "A detailed owner listing ready for a supported image upload and review.",
    rentAmountMinor: 125_000,
    currency: "BDT",
    address: "Dhanmondi, Dhaka",
    location: { type: "Point", coordinates: [90.4, 23.8] },
    type: "APARTMENT",
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Lift"],
    media: [
      {
        publicId: "rental-platform/properties/owner-1/existing-image",
        secureUrl: "https://example.com/existing-property.jpg",
        version: 1,
        format: "jpg",
        width: 1200,
        height: 800,
        bytes: 10_000,
      },
    ],
    status: "DRAFT",
    reviewReason: null,
    termsAcceptedAt: null,
    reviewedAt: null,
    archivedAt: null,
    createdAt: "2026-08-13T00:00:00.000Z",
    updatedAt: "2026-08-13T00:00:00.000Z",
  };
}
