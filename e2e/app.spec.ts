import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Explorer", () => {
  test("search filters server-side and is reflected in the URL", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("Search by name, provider or use case…").fill("claude");
    await expect(page).toHaveURL(/q=claude/);
    await expect(page.getByText(/of \d+ models/)).toBeVisible();
    const rows = page.locator('a[href^="/models/claude"]');
    await expect(rows.first()).toBeVisible();
    // Reload keeps the state — the URL is the source of truth.
    await page.reload();
    await expect(page.getByPlaceholder("Search by name, provider or use case…")).toHaveValue("claude");
  });

  test("empty state offers a reset", async ({ page }) => {
    await page.goto("/?q=zzzz-no-such-model");
    await expect(page.getByText(/No models match/i)).toBeVisible();
    await page.getByRole("button", { name: /reset|clear all/i }).first().click();
    await expect(page).not.toHaveURL(/q=zzzz/);
  });

  test("Ctrl+K palette jumps to Smart Pick", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.type("smart pick");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/pick/);
  });
});

test.describe("Smart Pick", () => {
  test("weights re-rank models and must-haves exclude others", async ({ page }) => {
    await page.goto("/pick");
    await expect(page.getByText("#1 match")).toBeVisible();
    await page.getByRole("button", { name: "Best quality" }).click();
    await expect(page).toHaveURL(/w=1,5,2,0/);
    await page.getByRole("button", { name: "Vision" }).click();
    await expect(page).toHaveURL(/caps=vision/);
    await expect(page.getByText(/excluded by your must-haves/)).toBeVisible();
    await expect(page.getByLabel(/Match score \d+ out of 100/).first()).toBeVisible();
  });
});

test.describe("Traffic Router", () => {
  test("a three-tier plan shows savings vs all-frontier", async ({ page }) => {
    await page.goto("/router");
    await page.getByRole("button", { name: /Three tiers/ }).click();
    await expect(page.getByLabel(/^Model for Tier/)).toHaveCount(3);
    await expect(page).toHaveURL(/r=[^&]+:60,[^&]+:30,[^&]+:10/);
    const bill = page.getByRole("complementary", { name: "Routed bill" });
    await expect(bill.getByText("Saved per month")).toBeVisible();
    await expect(bill.getByText(/−\d+(\.\d)?%/)).toBeVisible();
  });
});

test.describe("Simulator", () => {
  test("budget mode picks the smartest model that fits", async ({ page }) => {
    await page.goto("/simulate");
    await page.getByLabel("Monthly budget in US dollars").fill("50");
    await expect(page.getByText(/Smartest within \$50/)).toBeVisible();
    await expect(page).toHaveURL(/budget=50/);
  });
});

test.describe("Duel", () => {
  test("pin two models from their pages and compare", async ({ page }) => {
    await page.goto("/models/claude-sonnet-5-5");
    await page.getByRole("button", { name: "Pin to Duel" }).click();
    await expect(page.getByRole("button", { name: "Pinned to Duel" })).toBeVisible();
    await page.goto("/models/gpt-6.2-sol");
    await page.getByRole("button", { name: "Pin to Duel" }).click();
    await expect(page.getByRole("button", { name: "Pinned to Duel" })).toBeVisible();
    await page.goto("/duel");
    await expect(page.getByRole("button", { name: "Remove Claude Sonnet 5.5" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove GPT-6.2 Sol" })).toBeVisible();
  });
});

test.describe("Submissions", () => {
  test("drawer validates, submits, and a moderator accepts it into the catalog", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Suggest" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await drawer.getByRole("tab", { name: /price change/i }).click();
    await drawer.getByRole("button", { name: "Submit for review" }).click();
    await expect(drawer.getByText(/fields? to fix/)).toBeVisible();

    await drawer.getByRole("combobox").first().selectOption("claude-sonnet-5-5");
    await drawer.getByPlaceholder("e.g. 2.5").fill("1.5");
    await drawer.getByPlaceholder("e.g. 10").fill("7.5");
    await drawer.getByPlaceholder("https://…").fill("https://www.anthropic.com/pricing");
    await expect(drawer.getByText("Looks good — ready to send.")).toBeVisible();
    await drawer.getByRole("button", { name: "Submit for review" }).click();
    await expect(drawer.getByText(/Submission #\d+|received|Thanks/i).first()).toBeVisible();

    await page.goto("/submissions");
    const [patch] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/submissions/") && r.request().method() === "PATCH"),
      page.getByRole("button", { name: "Accept" }).first().click(),
    ]);
    expect(patch.status()).toBe(200);

    await page.goto("/models/claude-sonnet-5-5");
    await expect(page.getByText("Price history")).toBeVisible();
    await expect(page.getByText(/−25%/).first()).toBeVisible();
  });
});

test.describe("Responsive @mobile", () => {
  test("mobile menu navigates @mobile", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Router" }).click();
    await expect(page).toHaveURL(/\/router/);
    await expect(page.getByRole("heading", { name: "Route traffic, not budgets." })).toBeVisible();
  });
});

test.describe("Accessibility (axe)", () => {
  for (const path of ["/", "/pick", "/simulate", "/router", "/duel", "/map", "/submissions", "/models/claude-sonnet-5-5"]) {
    test(`no serious or critical violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
    });
  }
});
