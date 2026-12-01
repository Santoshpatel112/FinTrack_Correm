import type {
  ExpenseCreatedEvent,
  MonthlySummaryResponse,
  TransactionRecord,
} from "@fintrack/shared-contracts";
import { type ISummaryCache, buildSummaryCacheKey } from "../src/cache/summary.cache";
import type { IEventPublisher } from "../src/messaging/rabbitmq.publisher";
import type { ITransactionRepository } from "../src/repositories/transaction.repository";
import { TransactionService } from "../src/services/transaction.service";

class InMemorySummaryCache implements ISummaryCache {
  public readonly store = new Map<string, MonthlySummaryResponse>();

  async get(userId: string, month: string): Promise<MonthlySummaryResponse | null> {
    return this.store.get(buildSummaryCacheKey(userId, month)) ?? null;
  }

  async set(userId: string, month: string, summary: MonthlySummaryResponse): Promise<void> {
    this.store.set(buildSummaryCacheKey(userId, month), summary);
  }

  async invalidateMonths(userId: string, months: string[]): Promise<void> {
    for (const month of months) {
      this.store.delete(buildSummaryCacheKey(userId, month));
    }
  }

  isConnected(): boolean {
    return true;
  }

  async close(): Promise<void> {
    return Promise.resolve();
  }
}

describe("Monthly Summary Cache-Aside Strategy", () => {
  const sampleSummary: MonthlySummaryResponse = {
    month: "2026-11",
    totalIncome: 95000,
    totalExpense: 22000,
    balance: 73000,
    categoryBreakdown: [],
  };

  function createDeps(cache: ISummaryCache) {
    const storedRecord: TransactionRecord = {
      id: "tx-1",
      userId: "user-a",
      amount: 1500,
      type: "expense",
      category: "Food & Dining",
      date: "2026-11-10T10:00:00.000Z",
      createdAt: "2026-11-10T10:00:00.000Z",
      updatedAt: "2026-11-10T10:00:00.000Z",
    };

    const repository: jest.Mocked<ITransactionRepository> = {
      create: jest.fn().mockResolvedValue(storedRecord),
      findById: jest.fn().mockResolvedValue(storedRecord),
      findPaginated: jest.fn(),
      updateById: jest.fn().mockResolvedValue({
        ...storedRecord,
        date: "2026-12-02T10:00:00.000Z",
      }),
      deleteById: jest.fn().mockResolvedValue(true),
      getMonthlySummary: jest.fn().mockResolvedValue(sampleSummary),
      getAdminStats: jest.fn().mockResolvedValue({
        totalTransactions: 0,
        totalIncomeVolume: 0,
        totalExpenseVolume: 0,
        netPlatformVolume: 0,
        recentTransactions: [],
      }),
    };

    const eventPublisher: IEventPublisher = {
      publishExpenseCreated: jest.fn<Promise<void>, [ExpenseCreatedEvent]>().mockResolvedValue(),
      isConnected: () => true,
      close: async () => undefined,
    };

    const service = new TransactionService(repository, eventPublisher, cache);
    return { service, repository };
  }

  it("caches monthly summary on miss, serves subsequent hits, and isolates users", async () => {
    const cache = new InMemorySummaryCache();
    const { service, repository } = createDeps(cache);

    const first = await service.getMonthlySummary("user-a", "2026-11");
    const second = await service.getMonthlySummary("user-a", "2026-11");

    expect(first).toEqual(sampleSummary);
    expect(second).toEqual(sampleSummary);
    expect(repository.getMonthlySummary).toHaveBeenCalledTimes(1);

    // Different user must miss User A's cache entry
    await service.getMonthlySummary("user-b", "2026-11");
    expect(repository.getMonthlySummary).toHaveBeenCalledTimes(2);
    expect(cache.store.has(buildSummaryCacheKey("user-a", "2026-11"))).toBe(true);
    expect(cache.store.has(buildSummaryCacheKey("user-b", "2026-11"))).toBe(true);
  });

  it("invalidates affected month caches on create, cross-month update, and delete", async () => {
    const cache = new InMemorySummaryCache();
    const { service } = createDeps(cache);

    await cache.set("user-a", "2026-11", sampleSummary);
    await cache.set("user-a", "2026-12", { ...sampleSummary, month: "2026-12" });
    await cache.set("user-b", "2026-11", sampleSummary);

    await service.createTransaction("user-a", {
      amount: 1500,
      type: "expense",
      category: "Food & Dining",
      date: "2026-11-10T10:00:00.000Z",
    });
    expect(cache.store.has(buildSummaryCacheKey("user-a", "2026-11"))).toBe(false);
    expect(cache.store.has(buildSummaryCacheKey("user-b", "2026-11"))).toBe(true);

    // Re-populate 2026-11, then move transaction from 2026-11 to 2026-12
    await cache.set("user-a", "2026-11", sampleSummary);
    await service.updateTransaction("user-a", "tx-1", {
      date: "2026-12-02T10:00:00.000Z",
    });
    expect(cache.store.has(buildSummaryCacheKey("user-a", "2026-11"))).toBe(false);
    expect(cache.store.has(buildSummaryCacheKey("user-a", "2026-12"))).toBe(false);

    await cache.set("user-a", "2026-11", sampleSummary);
    await service.deleteTransaction("user-a", "tx-1");
    expect(cache.store.has(buildSummaryCacheKey("user-a", "2026-11"))).toBe(false);
  });

  it("degrades gracefully when Redis cache operations throw errors", async () => {
    const failingCache: ISummaryCache = {
      get: jest.fn().mockRejectedValue(new Error("Redis ECONNREFUSED")),
      set: jest.fn().mockRejectedValue(new Error("Redis ECONNREFUSED")),
      invalidateMonths: jest.fn().mockRejectedValue(new Error("Redis ECONNREFUSED")),
      isConnected: () => false,
      close: async () => undefined,
    };
    const { service, repository } = createDeps(failingCache);

    const summary = await service.getMonthlySummary("user-a", "2026-11");
    expect(summary).toEqual(sampleSummary);
    expect(repository.getMonthlySummary).toHaveBeenCalledTimes(1);

    await expect(
      service.createTransaction("user-a", {
        amount: 1500,
        type: "expense",
        category: "Food & Dining",
        date: "2026-11-10T10:00:00.000Z",
      })
    ).resolves.toBeDefined();
  });
});
