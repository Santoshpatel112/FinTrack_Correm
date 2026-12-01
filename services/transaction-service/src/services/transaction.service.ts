import { randomUUID } from "node:crypto";
import type {
  AdminTransactionStats,
  CreateTransactionInput,
  ExpenseCreatedEvent,
  MonthlySummaryResponse,
  PaginatedTransactionsResponse,
  TransactionFilterQuery,
  TransactionRecord,
  UpdateTransactionInput,
} from "@fintrack/shared-contracts";
import { logger } from "../config/logger";
import { type ISummaryCache, NoopSummaryCache } from "../cache/summary.cache";
import type { IEventPublisher } from "../messaging/rabbitmq.publisher";
import type { ITransactionRepository } from "../repositories/transaction.repository";
import { AppError } from "../utils/app-error";

function toUtcMonthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export class TransactionService {
  constructor(
    private readonly transactionRepository: ITransactionRepository,
    private readonly eventPublisher: IEventPublisher,
    private readonly summaryCache: ISummaryCache = new NoopSummaryCache()
  ) {}

  async createTransaction(
    userId: string,
    input: CreateTransactionInput,
    requestId?: string
  ): Promise<TransactionRecord> {
    const created = await this.transactionRepository.create(userId, input);
    await this.safeInvalidateMonths(userId, [toUtcMonthKey(created.date)]);

    // Publish expense events asynchronously so alert processing never delays the HTTP response
    if (created.type === "expense") {
      const event: ExpenseCreatedEvent = {
        eventId: randomUUID(),
        eventType: "expense.created",
        userId: created.userId,
        transactionId: created.id,
        amount: created.amount,
        category: created.category,
        occurredAt: created.date,
      };

      void this.eventPublisher.publishExpenseCreated(event, requestId).catch((error) => {
        logger.error(
          {
            requestId,
            transactionId: created.id,
            err: error instanceof Error ? error.message : error,
          },
          "Async expense event publish failed"
        );
      });
    }

    return created;
  }

  async listTransactions(
    userId: string,
    filter: TransactionFilterQuery
  ): Promise<PaginatedTransactionsResponse> {
    return this.transactionRepository.findPaginated(userId, filter);
  }

  private async loadOwnedTransaction(
    userId: string,
    transactionId: string,
    actionVerb: "modify" | "delete"
  ): Promise<TransactionRecord> {
    const existingTransaction = await this.transactionRepository.findById(transactionId);
    if (!existingTransaction) {
      throw new AppError(404, "Transaction not found");
    }
    if (existingTransaction.userId !== userId) {
      throw new AppError(403, `You do not have permission to ${actionVerb} this transaction`);
    }
    return existingTransaction;
  }

  private async safeInvalidateMonths(userId: string, months: string[]): Promise<void> {
    try {
      await this.summaryCache.invalidateMonths(userId, months);
    } catch (error) {
      logger.warn(
        { userId, months, err: error instanceof Error ? error.message : error },
        "Cache invalidation failed; continuing"
      );
    }
  }

  async updateTransaction(
    userId: string,
    transactionId: string,
    input: UpdateTransactionInput
  ): Promise<TransactionRecord> {
    const previousTransaction = await this.loadOwnedTransaction(userId, transactionId, "modify");

    const updatedTransaction = await this.transactionRepository.updateById(transactionId, input);
    if (!updatedTransaction) {
      throw new AppError(404, "Transaction not found");
    }

    await this.safeInvalidateMonths(userId, [
      toUtcMonthKey(previousTransaction.date),
      toUtcMonthKey(updatedTransaction.date),
    ]);

    return updatedTransaction;
  }

  async deleteTransaction(userId: string, transactionId: string): Promise<void> {
    const existingTransaction = await this.loadOwnedTransaction(userId, transactionId, "delete");
    await this.transactionRepository.deleteById(transactionId);
    await this.safeInvalidateMonths(userId, [toUtcMonthKey(existingTransaction.date)]);
  }

  async getMonthlySummary(userId: string, month: string): Promise<MonthlySummaryResponse> {
    try {
      const cachedSummary = await this.summaryCache.get(userId, month);
      if (cachedSummary) {
        return cachedSummary;
      }
    } catch (error) {
      logger.warn(
        { userId, month, err: error instanceof Error ? error.message : error },
        "Cache read failed; falling back to database"
      );
    }

    const computedSummary = await this.transactionRepository.getMonthlySummary(userId, month);

    try {
      await this.summaryCache.set(userId, month, computedSummary);
    } catch (error) {
      logger.warn(
        { userId, month, err: error instanceof Error ? error.message : error },
        "Cache write failed; returning computed summary"
      );
    }

    return computedSummary;
  }

  async getAdminStats(): Promise<AdminTransactionStats> {
    return this.transactionRepository.getAdminStats();
  }
}
