#!/usr/bin/env node
/**
 * Idempotent Demo Data Seeder for FinTrack.
 * Communicates strictly through the API Gateway so microservice database
 * boundaries and RabbitMQ event flows are exercised end-to-end.
 */

const GATEWAY_URL = (process.env.GATEWAY_URL || process.env.NEXT_PUBLIC_API_GATEWAY_URL || "http://localhost:4000").replace(/\/$/, "");
const DEMO_NAME = process.env.DEMO_USER_NAME || "Aarav Mehta";
const DEMO_EMAIL = process.env.DEMO_USER_EMAIL || "demo@fintrack.in";
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || "DemoUser@123";
const DEFAULT_THRESHOLD = Number(process.env.DEFAULT_EXPENSE_THRESHOLD || "10000");

function formatIsoDate(monthsAgo, dayOfMonth) {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, dayOfMonth, 10, 0, 0));
  return target.toISOString();
}

const SAMPLE_TRANSACTIONS = [
  // Two months ago
  { amount: 95000, type: "income", category: "Salary", date: formatIsoDate(2, 1), note: "Monthly salary credit" },
  { amount: 22000, type: "expense", category: "Rent & Housing", date: formatIsoDate(2, 4), note: "2BHK apartment rent" },
  { amount: 4200, type: "expense", category: "Food & Dining", date: formatIsoDate(2, 9), note: "Groceries & dining" },
  { amount: 2600, type: "expense", category: "Utilities", date: formatIsoDate(2, 14), note: "Electricity & fiber internet" },
  { amount: 3800, type: "expense", category: "Transport", date: formatIsoDate(2, 20), note: "Fuel & metro pass" },

  // Last month
  { amount: 95000, type: "income", category: "Salary", date: formatIsoDate(1, 1), note: "Monthly salary credit" },
  { amount: 18500, type: "income", category: "Freelance", date: formatIsoDate(1, 11), note: "UI architecture consulting" },
  { amount: 22000, type: "expense", category: "Rent & Housing", date: formatIsoDate(1, 4), note: "2BHK apartment rent" },
  { amount: 12800, type: "expense", category: "Travel", date: formatIsoDate(1, 16), note: "Weekend flight & hotel booking" },
  { amount: 5400, type: "expense", category: "Food & Dining", date: formatIsoDate(1, 19), note: "Weekly groceries & dinner" },
  { amount: 3100, type: "expense", category: "Healthcare", date: formatIsoDate(1, 24), note: "Dental checkup & pharmacy" },

  // Current month
  { amount: 98000, type: "income", category: "Salary", date: formatIsoDate(0, 1), note: "Monthly salary credit" },
  { amount: 12000, type: "income", category: "Investments", date: formatIsoDate(0, 5), note: "Mutual fund dividend" },
  { amount: 22000, type: "expense", category: "Rent & Housing", date: formatIsoDate(0, 3), note: "2BHK apartment rent" },
  { amount: 14500, type: "expense", category: "Shopping", date: formatIsoDate(0, 7), note: "Ergonomic office chair" },
  { amount: 4850, type: "expense", category: "Food & Dining", date: formatIsoDate(0, 10), note: "Supermarket & coffee" },
  { amount: 2450, type: "expense", category: "Utilities", date: formatIsoDate(0, 12), note: "Electricity & mobile bill" },
  { amount: 1900, type: "expense", category: "Entertainment", date: formatIsoDate(0, 14), note: "Streaming & weekend movie" },
];

async function apiRequest(path, options = {}) {
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function seedDemoData() {
  console.log(`Seeding FinTrack demo account via API Gateway: ${GATEWAY_URL}`);

  let authResult = await apiRequest("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name: DEMO_NAME,
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    }),
  });

  if (authResult.status === 409) {
    authResult = await apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: DEMO_EMAIL,
        password: DEMO_PASSWORD,
      }),
    });
  }

  if (authResult.status >= 400 || !authResult.body?.data?.tokens?.accessToken) {
    throw new Error(`Authentication failed: ${JSON.stringify(authResult.body)}`);
  }

  const accessToken = authResult.body.data.tokens.accessToken;
  const authHeaders = { Authorization: `Bearer ${accessToken}` };

  // Configure expense alert threshold before creating sample expenses
  const thresholdResult = await apiRequest("/api/notifications/settings/threshold", {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ expenseAlertThreshold: DEFAULT_THRESHOLD }),
  });
  if (thresholdResult.status >= 400) {
    console.warn("Threshold configuration warning:", thresholdResult.body);
  }

  // Check if demo user already has transactions so seeding stays idempotent
  const existingTx = await apiRequest("/api/transactions?limit=1", {
    method: "GET",
    headers: authHeaders,
  });

  const existingCount = existingTx.body?.data?.pagination?.totalItems ?? 0;
  if (existingCount > 0 && !process.argv.includes("--force")) {
    console.log(`Demo account already has ${existingCount} transactions. Skipping insert (pass --force to add again).`);
    return;
  }

  for (const tx of SAMPLE_TRANSACTIONS) {
    const res = await apiRequest("/api/transactions", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify(tx),
    });
    if (res.status >= 400) {
      throw new Error(`Failed creating sample transaction: ${JSON.stringify(res.body)}`);
    }
  }

  console.log(`Seeded ${SAMPLE_TRANSACTIONS.length} transactions across 3 months for ${DEMO_EMAIL}.`);
}

seedDemoData().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
