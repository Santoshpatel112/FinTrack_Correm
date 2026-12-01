import { randomUUID } from "node:crypto";
import type {
  CreateTransactionInput,
  ExpenseCreatedEvent,
  MonthlySummaryResponse,
  PaginatedTransactionsResponse,
  TransactionFilterQuery,
  TransactionRecord,
  UpdateTransactionInput,
} from "@fintrack/shared-contracts";
import { logger } from "../config/logger";
import type { IEventPublisher } from "../messaging/rabbitmq.publisher";
import type { ITransactionRepository } from "../repositories/transaction.repository";
import { AppError } from "../utils/app-error";

export class TransactionService {
  constructor(
    private readonly transactionRepository: ITransactionRepository,
    private readonly eventPublisher: IEventPublisher
  ) {}

  async createTransaction(
    userId: string,
    input: CreateTransactionInput,
    requestId?: string
  ): Promise<TransactionRecord> {
    const created = await this.transactionRepository.create(userId, input);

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

  async updateTransaction(
    userId: string,
    transactionId: string,
    input: UpdateTransactionInput
  ): Promise<TransactionRecord> {
    await this.loadOwnedTransaction(userId, transactionId, "modify");

    const updatedTransaction = await this.transactionRepository.updateById(transactionId, input);
    if (!updatedTransaction) {
      throw new AppError(404, "Transaction not found");
    }
    return updatedTransaction;
  }

  async deleteTransaction(userId: string, transactionId: string): Promise<void> {
    await this.loadOwnedTransaction(userId, transactionId, "delete");
    await this.transactionRepository.deleteById(transactionId);
  }

  async getMonthlySummary(userId: string, month: string): Promise<MonthlySummaryResponse> {
    return this.transactionRepository.getMonthlySummary(userId, month);
  }
}
