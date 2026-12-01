import type { NextFunction, Response } from "express";
import type {
  CreateTransactionInput,
  MonthlySummaryQuery,
  TransactionFilterQuery,
  UpdateTransactionInput,
} from "@fintrack/shared-contracts";
import type { AuthenticatedRequest } from "../middleware/request-context";
import type { TransactionService } from "../services/transaction.service";
import { AppError } from "../utils/app-error";

export class TransactionController {
  constructor(private readonly transactionService: TransactionService) {}

  private requireUserId(req: AuthenticatedRequest): string {
    if (!req.authenticatedUserId) {
      throw new AppError(401, "Authentication required");
    }
    return req.authenticatedUserId;
  }

  create = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const transaction = await this.transactionService.createTransaction(
        userId,
        req.body as CreateTransactionInput,
        req.requestId
      );
      res.status(201).json({
        success: true,
        data: { transaction },
      });
    } catch (error) {
      next(error);
    }
  };

  list = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const ledgerFilter = req.validatedQuery as TransactionFilterQuery;
      const paginatedTransactions = await this.transactionService.listTransactions(
        userId,
        ledgerFilter
      );
      res.status(200).json({
        success: true,
        data: paginatedTransactions,
      });
    } catch (error) {
      next(error);
    }
  };

  summary = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const { month } = req.validatedQuery as MonthlySummaryQuery;
      const monthlySummary = await this.transactionService.getMonthlySummary(userId, month);
      res.status(200).json({
        success: true,
        data: { summary: monthlySummary },
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const transactionId = req.params.id;
      if (typeof transactionId !== "string" || !transactionId) {
        throw new AppError(400, "Transaction ID is required");
      }
      const transaction = await this.transactionService.updateTransaction(
        userId,
        transactionId,
        req.body as UpdateTransactionInput
      );
      res.status(200).json({
        success: true,
        data: { transaction },
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = this.requireUserId(req);
      const transactionId = req.params.id;
      if (typeof transactionId !== "string" || !transactionId) {
        throw new AppError(400, "Transaction ID is required");
      }
      await this.transactionService.deleteTransaction(userId, transactionId);
      res.status(200).json({
        success: true,
        message: "Transaction deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  adminStats = async (
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const stats = await this.transactionService.getAdminStats();
      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  };
}
