import { expect, test, type Page } from "@playwright/test";

const GATEWAY_URL = (process.env.E2E_GATEWAY_URL ?? "http://localhost:4000").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@fintrack.in";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "AdminUser@123";

function buildUniqueUser(suffix: string) {
  const token = `${Date.now()}_${suffix}`;
  return {
    name: `E2E User ${suffix}`,
    email: `e2e.${token}@example.com`,
    password: "E2eUser@12345",
  };
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getPreviousMonthKey(): string {
  const now = new Date();
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function signInViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("FinTrack End-to-End Journeys", () => {
  test("1-6 & 9: registration, login, dashboard, transaction CRUD, and threshold notification", async ({
    page,
  }) => {
    const user = buildUniqueUser("crud");
    const currentMonth = getCurrentMonthKey();

    // 1. User registration
    await page.goto("/register");
    await page.locator("#full-name").fill(user.name);
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill(user.password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(`Welcome, ${user.name}`)).toBeVisible();

    // Sign out and verify explicit user login (2)
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signInViaUi(page, user.email, user.password);

    // 3. Dashboard loading & KPI summary cards
    await expect(page.getByRole("heading", { name: "Monthly Overview" })).toBeVisible();
    await expect(page.getByText("Total Income")).toBeVisible();
    await expect(page.getByText("Total Expense", { exact: true })).toBeVisible();
    await expect(page.getByText("Net Balance")).toBeVisible();

    // 4. Transaction creation
    await page.getByRole("button", { name: "Add Transaction" }).click();
    const modal = page.getByRole("dialog");
    await modal.getByLabel("Income").check();
    await modal.locator("#tx-amount").fill("55000");
    await modal.locator("#tx-category").selectOption("Salary");
    await modal.locator("#tx-date").fill(`${currentMonth}-10`);
    await modal.locator("#tx-note").fill("E2E Salary Entry");
    await modal.getByRole("button", { name: "Add transaction" }).click();

    await expect(page.getByText("E2E Salary Entry")).toBeVisible();
    await expect(page.getByText(/\+₹55,000/)).toBeVisible();

    // 5. Transaction editing
    await page.getByRole("button", { name: "Edit Salary transaction" }).click();
    await expect(modal).toBeVisible();
    await expect(modal.locator("#tx-note")).toHaveValue("E2E Salary Entry");
    await modal.locator("#tx-amount").fill("62000");
    await modal.locator("#tx-note").fill("Updated E2E Salary");
    await modal.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Updated E2E Salary")).toBeVisible();
    await expect(page.getByText(/\+₹62,000/)).toBeVisible();

    // 9. Expense threshold notification (default threshold = ₹10,000 -> emit > threshold)
    await page.getByRole("button", { name: "Add Transaction" }).click();
    await modal.getByLabel("Expense").check();
    await modal.locator("#tx-amount").fill("14500");
    await modal.locator("#tx-category").selectOption("Shopping");
    await modal.locator("#tx-date").fill(`${currentMonth}-12`);
    await modal.locator("#tx-note").fill("Studio Monitor Purchase");
    await modal.getByRole("button", { name: "Add transaction" }).click();

    await expect(page.getByText("Studio Monitor Purchase")).toBeVisible();
    await expect(page.getByRole("button", { name: /Notifications, [1-9]\d* unread/ })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: /Notifications,/ }).click();
    const notificationRegion = page.getByRole("region", {
      name: "Expense notifications and threshold settings",
    });
    await expect(notificationRegion.getByText(/High Expense Alert: ₹14,500/)).toBeVisible();
    await notificationRegion.getByRole("button", { name: /Mark notification .* as read/ }).first().click();
    await expect(page.getByRole("button", { name: "Notifications, 0 unread" })).toBeVisible();

    // 6. Transaction deletion
    await page.getByRole("button", { name: "Delete Salary transaction" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Transaction?" });
    await deleteDialog.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Updated E2E Salary")).toHaveCount(0);
  });

  test("7 & 8: monthly filtering and ledger pagination", async ({ page, request }) => {
    const user = buildUniqueUser("filter_page");
    const currentMonth = getCurrentMonthKey();
    const previousMonth = getPreviousMonthKey();

    // Provision an isolated test user via Auth API and seed 12 transactions for clean pagination + month filter checks
    const regRes = await request.post(`${GATEWAY_URL}/api/auth/register`, {
      data: user,
    });
    expect(regRes.ok()).toBeTruthy();
    const regJson = (await regRes.json()) as {
      data: { tokens: { accessToken: string } };
    };
    const token = regJson.data.tokens.accessToken;

    for (let i = 1; i <= 11; i += 1) {
      const txRes = await request.post(`${GATEWAY_URL}/api/transactions`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          amount: 100 * i,
          type: "expense",
          category: "Food & Dining",
          date: `${currentMonth}-${String(Math.min(i, 28)).padStart(2, "0")}T10:00:00.000Z`,
          note: `Paginated Item ${i}`,
        },
      });
      expect(txRes.ok()).toBeTruthy();
    }

    const prevMonthRes = await request.post(`${GATEWAY_URL}/api/transactions`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        amount: 4200,
        type: "expense",
        category: "Utilities",
        date: `${previousMonth}-15T10:00:00.000Z`,
        note: "Previous Month Utility",
      },
    });
    expect(prevMonthRes.ok()).toBeTruthy();

    await signInViaUi(page, user.email, user.password);

    // 8. Verify pagination across 11 entries in the current month
    await page.locator("#filter-month").fill(currentMonth);
    await expect(page.getByText("Page 1 of 2")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await page.getByRole("button", { name: "Previous" }).click();
    await expect(page.getByText("Page 1 of 2")).toBeVisible();

    // 7. Verify monthly filtering switches cleanly to previous month
    await page.locator("#filter-month").fill(previousMonth);
    await expect(page.getByText("Previous Month Utility")).toBeVisible();
    await expect(page.getByText("Paginated Item 11")).toHaveCount(0);
  });

  test("10: admin authorization blocks USER and grants ADMIN access to /admin", async ({
    page,
    request,
  }) => {
    const standardUser = buildUniqueUser("rbac");
    const regRes = await request.post(`${GATEWAY_URL}/api/auth/register`, {
      data: standardUser,
    });
    expect(regRes.ok()).toBeTruthy();

    // Ordinary user signs in and attempts to open /admin directly
    await signInViaUi(page, standardUser.email, standardUser.password);
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Administrator Access Required" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Dashboard" }).click();
    await expect(page).toHaveURL(/\/$/);

    // Sign out and sign in with bootstrapped Admin credentials
    await page.getByRole("button", { name: "Sign out" }).click();
    await signInViaUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.getByRole("link", { name: "Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "FinTrack Admin Console" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Registered Users" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent Platform Transactions" })).toBeVisible();
  });
});
