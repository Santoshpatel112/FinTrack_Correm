import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import type {
  AdminTransactionStats,
  CategorySummaryItem,
  CreateTransactionInput,
  ExpenseCreatedEvent,
  MonthlySummaryResponse,
  PaginatedTransactionsResponse,
  TransactionFilterQuery,
  TransactionRecord,
  UpdateTransactionInput,
} from "@fintrack/shared-contracts";
import { createTransactionApp } from "../src/app";
import { loadTransactionEnv } from "../src/config/env";
import type { IEventPublisher } from "../src/messaging/rabbitmq.publisher";
import type { ITransactionRepository } from "../src/repositories/transaction.repository";
import { getUtcMonthBounds } from "../src/utils/date-range";

class InMemoryTransactionRepository implements ITransactionRepository {
  private readonly records = new Map<string, TransactionRecord>();

  async create(userId: string, input: CreateTransactionInput): Promise<TransactionRecord> {
    const now = new Date().toISOString();
    const record: TransactionRecord = {
      id: randomUUID(),
      userId,
      amount: input.amount,
      type: input.type,
      category: input.category,
      date: new Date(input.date).toISOString(),
      ...(input.note !== undefined ? { note: input.note } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.records.set(record.id, record);
    return record;
  }

  async findById(transactionId: string): Promise<TransactionRecord | null> {
    return this.records.get(transactionId) ?? null;
  }

  async findPaginated(
    userId: string,
    filter: TransactionFilterQuery
  ): Promise<PaginatedTransactionsResponse> {
    let items = Array.from(this.records.values()).filter((item) => item.userId === userId);

    if (filter.month) {
      const { start, end } = getUtcMonthBounds(filter.month);
      items = items.filter((item) => {
        const time = new Date(item.date).getTime();
        return time >= start.getTime() && time < end.getTime();
      });
    }
    if (filter.type) {
      items = items.filter((item) => item.type === filter.type);
    }
    if (filter.category) {
      items = items.filter((item) => item.category === filter.category);
    }

    items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const totalItems = items.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / filter.limit));
    const offset = (filter.page - 1) * filter.limit;
    const paged = items.slice(offset, offset + filter.limit);

    return {
      items: paged,
      pagination: {
        page: filter.page,
        limit: filter.limit,
        totalItems,
        totalPages,
        hasNextPage: filter.page < totalPages,
        hasPreviousPage: filter.page > 1,
      },
    };
  }

  async updateById(
    transactionId: string,
    input: UpdateTransactionInput
  ): Promise<TransactionRecord | null> {
    const existing = this.records.get(transactionId);
    if (!existing) return null;

    const updated: TransactionRecord = {
      ...existing,
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.date !== undefined ? { date: new Date(input.date).toISOString() } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.records.set(transactionId, updated);
    return updated;
  }

  async deleteById(transactionId: string): Promise<boolean> {
    return this.records.delete(transactionId);
  }

  async getMonthlySummary(userId: string, month: string): Promise<MonthlySummaryResponse> {
    const { start, end } = getUtcMonthBounds(month);
    const matching = Array.from(this.records.values()).filter((item) => {
      const time = new Date(item.date).getTime();
      return item.userId === userId && time >= start.getTime() && time < end.getTime();
    });

    const grouped = new Map<string, CategorySummaryItem>();
    let totalIncome = 0;
    let totalExpense = 0;

    for (const item of matching) {
      if (item.type === "income") {
        totalIncome += item.amount;
      } else {
        totalExpense += item.amount;
      }
      const key = `${item.type}:${item.category}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.totalAmount = Number((existing.totalAmount + item.amount).toFixed(2));
        existing.transactionCount += 1;
      } else {
        grouped.set(key, {
          category: item.category,
          type: item.type,
          totalAmount: Number(item.amount.toFixed(2)),
          transactionCount: 1,
        });
      }
    }

    return {
      month,
      totalIncome: Number(totalIncome.toFixed(2)),
      totalExpense: Number(totalExpense.toFixed(2)),
      balance: Number((totalIncome - totalExpense).toFixed(2)),
      categoryBreakdown: Array.from(grouped.values()).sort(
        (a, b) => b.totalAmount - a.totalAmount
      ),
    };
  }

  async getAdminStats(): Promise<AdminTransactionStats> {
    const all = Array.from(this.records.values());
    let totalIncomeVolume = 0;
    let totalExpenseVolume = 0;
    for (const item of all) {
      if (item.type === "income") totalIncomeVolume += item.amount;
      else totalExpenseVolume += item.amount;
    }
    return {
      totalTransactions: all.length,
      totalIncomeVolume,
      totalExpenseVolume,
      netPlatformVolume: totalIncomeVolume - totalExpenseVolume,
      recentTransactions: all.slice(0, 10).map((item) => ({
        id: item.id,
        userId: item.userId,
        amount: item.amount,
        type: item.type,
        category: item.category,
        date: item.date,
      })),
    };
  }
}

class MockEventPublisher implements IEventPublisher {
  public readonly publishedEvents: ExpenseCreatedEvent[] = [];

  async publishExpenseCreated(event: ExpenseCreatedEvent): Promise<void> {
    this.publishedEvents.push(event);
  }

  isConnected(): boolean {
    return true;
  }

  async close(): Promise<void> {
    return Promise.resolve();
  }
}

describe("Transaction Service API", () => {
  const env = loadTransactionEnv({ NODE_ENV: "test" });

  function signUserToken(userId: string, email = "user@fintrack.in") {
    return jwt.sign({ sub: userId, email, tokenType: "access" }, env.JWT_ACCESS_SECRET, {
      expiresIn: "15m",
    });
  }

  function buildTestApp() {
    const repository = new InMemoryTransactionRepository();
    const eventPublisher = new MockEventPublisher();
    const app = createTransactionApp({ env, repository, eventPublisher });
    return { app, eventPublisher };
  }

  it("GET /health returns service name and ok status", async () => {
    const { app } = buildTestApp();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      service: "transaction-service",
      status: "ok",
    });
  });

  it("POST /transactions creates income without event and expense with expense.created event", async () => {
    const { app, eventPublisher } = buildTestApp();
    const token = signUserToken("user-1");

    const incomeRes = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        amount: 85000,
        type: "income",
        category: "Salary",
        date: "2026-11-01T10:00:00.000Z",
        note: "November salary",
      });

    expect(incomeRes.status).toBe(201);
    expect(incomeRes.body.data.transaction.amount).toBe(85000);
    expect(eventPublisher.publishedEvents).toHaveLength(0);

    const expenseRes = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        amount: 14500,
        type: "expense",
        category: "Rent & Housing",
        date: "2026-11-05T10:00:00.000Z",
        note: "Monthly apartment rent",
      });

    expect(expenseRes.status).toBe(201);
    expect(eventPublisher.publishedEvents).toHaveLength(1);
    expect(eventPublisher.publishedEvents[0]).toMatchObject({
      eventType: "expense.created",
      userId: "user-1",
      amount: 14500,
      category: "Rent & Housing",
    });
  });

  it("POST /transactions rejects invalid payloads with field errors", async () => {
    const { app } = buildTestApp();
    const token = signUserToken("user-1");

    const res = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        amount: -50,
        type: "transfer",
        category: "",
        date: "not-a-date",
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("enforces transaction ownership on update and delete", async () => {
    const { app } = buildTestApp();
    const ownerToken = signUserToken("owner-user");
    const otherToken = signUserToken("other-user");

    const createdRes = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        amount: 2500,
        type: "expense",
        category: "Food & Dining",
        date: "2026-11-10T12:00:00.000Z",
      });

    const txId = createdRes.body.data.transaction.id as string;

    const forbiddenUpdate = await request(app)
      .put(`/transactions/${txId}`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ amount: 9999 });
    expect(forbiddenUpdate.status).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/transactions/${txId}`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(forbiddenDelete.status).toBe(403);

    const ownerUpdate = await request(app)
      .put(`/transactions/${txId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ amount: 3100, note: "Updated dinner bill" });
    expect(ownerUpdate.status).toBe(200);
    expect(ownerUpdate.body.data.transaction.amount).toBe(3100);

    const ownerDelete = await request(app)
      .delete(`/transactions/${txId}`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerDelete.status).toBe(200);
  });

  it("supports filtering by month/type/category and pagination", async () => {
    const { app } = buildTestApp();
    const token = signUserToken("user-1");

    const entries = [
      { amount: 500, type: "expense", category: "Food & Dining", date: "2026-11-01T10:00:00.000Z" },
      { amount: 700, type: "expense", category: "Food & Dining", date: "2026-11-02T10:00:00.000Z" },
      { amount: 900, type: "expense", category: "Food & Dining", date: "2026-11-03T10:00:00.000Z" },
      { amount: 1200, type: "expense", category: "Transport", date: "2026-11-04T10:00:00.000Z" },
      { amount: 50000, type: "income", category: "Salary", date: "2026-10-15T10:00:00.000Z" },
    ];

    for (const entry of entries) {
      await request(app)
        .post("/transactions")
        .set("Authorization", `Bearer ${token}`)
        .send(entry);
    }

    const page1 = await request(app)
      .get("/transactions?month=2026-11&type=expense&category=Food%20%26%20Dining&page=1&limit=2")
      .set("Authorization", `Bearer ${token}`);

    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination).toMatchObject({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const page2 = await request(app)
      .get("/transactions?month=2026-11&type=expense&category=Food%20%26%20Dining&page=2&limit=2")
      .set("Authorization", `Bearer ${token}`);

    expect(page2.status).toBe(200);
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.pagination.hasNextPage).toBe(false);
  });

  it("GET /transactions/summary calculates monthly totals and category breakdown", async () => {
    const { app } = buildTestApp();
    const token = signUserToken("user-1");

    const sampleTransactions = [
      { amount: 90000, type: "income", category: "Salary", date: "2026-11-01T00:00:00.000Z" },
      { amount: 15000, type: "income", category: "Freelance", date: "2026-11-12T00:00:00.000Z" },
      { amount: 22000, type: "expense", category: "Rent & Housing", date: "2026-11-03T00:00:00.000Z" },
      { amount: 4500, type: "expense", category: "Food & Dining", date: "2026-11-15T00:00:00.000Z" },
      // Different month should be excluded
      { amount: 10000, type: "expense", category: "Travel", date: "2026-10-28T00:00:00.000Z" },
    ];

    for (const tx of sampleTransactions) {
      await request(app).post("/transactions").set("Authorization", `Bearer ${token}`).send(tx);
    }

    const res = await request(app)
      .get("/transactions/summary?month=2026-11")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({
      month: "2026-11",
      totalIncome: 105000,
      totalExpense: 26500,
      balance: 78500,
    });
    expect(res.body.data.summary.categoryBreakdown).toHaveLength(4);
  });

  it("GET /transactions/admin/stats rejects USER and allows ADMIN", async () => {
    const { app } = buildTestApp();
    const userToken = signUserToken("user-1");
    const adminToken = jwt.sign(
      { sub: "admin-1", email: "admin@fintrack.in", role: "ADMIN", tokenType: "access" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" }
    );

    const forbiddenRes = await request(app)
      .get("/transactions/admin/stats")
      .set("Authorization", `Bearer ${userToken}`);
    expect(forbiddenRes.status).toBe(403);

    await request(app).post("/transactions").set("Authorization", `Bearer ${userToken}`).send({
      amount: 50000,
      type: "income",
      category: "Salary",
      date: "2026-11-01T00:00:00.000Z",
    });

    const adminRes = await request(app)
      .get("/transactions/admin/stats")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.totalTransactions).toBe(1);
    expect(adminRes.body.data.totalIncomeVolume).toBe(50000);
  });

  it("GET /metrics exposes dependency health and request metrics", async () => {
    const { app } = buildTestApp();
    await request(app).get("/health");

    const metricsRes = await request(app).get("/metrics");
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('fintrack_service_up{service="transaction-service"} 1');
    expect(metricsRes.text).toContain('fintrack_dependency_up{service="transaction-service",dependency="redis"} 1');
    expect(metricsRes.text).toContain('fintrack_dependency_up{service="transaction-service",dependency="rabbitmq"} 1');
  });
});
