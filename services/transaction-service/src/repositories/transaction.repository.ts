import mongoose, { type FilterQuery } from "mongoose";
import type {
  AdminTransactionStats,
  CategorySummaryItem,
  CreateTransactionInput,
  MonthlySummaryResponse,
  PaginatedTransactionsResponse,
  TransactionFilterQuery,
  TransactionRecord,
  TransactionType,
  UpdateTransactionInput,
} from "@fintrack/shared-contracts";
import { TransactionModel, type TransactionDocument } from "../models/transaction.model";
import { getUtcMonthBounds } from "../utils/date-range";

export interface ITransactionRepository {
  create(userId: string, input: CreateTransactionInput): Promise<TransactionRecord>;
  findById(transactionId: string): Promise<TransactionRecord | null>;
  findPaginated(
    userId: string,
    filter: TransactionFilterQuery
  ): Promise<PaginatedTransactionsResponse>;
  updateById(
    transactionId: string,
    input: UpdateTransactionInput
  ): Promise<TransactionRecord | null>;
  deleteById(transactionId: string): Promise<boolean>;
  getMonthlySummary(userId: string, month: string): Promise<MonthlySummaryResponse>;
  getAdminStats(): Promise<AdminTransactionStats>;
}

function toTransactionRecord(doc: {
  _id: mongoose.Types.ObjectId | string;
  userId: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: Date;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}): TransactionRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    amount: doc.amount,
    type: doc.type,
    category: doc.category,
    date: doc.date.toISOString(),
    ...(doc.note !== undefined ? { note: doc.note } : {}),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class MongooseTransactionRepository implements ITransactionRepository {
  async create(userId: string, input: CreateTransactionInput): Promise<TransactionRecord> {
    const doc = await TransactionModel.create({
      userId,
      amount: input.amount,
      type: input.type,
      category: input.category,
      date: new Date(input.date),
      ...(input.note !== undefined ? { note: input.note } : {}),
    });
    return toTransactionRecord(doc);
  }

  async findById(transactionId: string): Promise<TransactionRecord | null> {
    if (!mongoose.isValidObjectId(transactionId)) {
      return null;
    }
    const doc = await TransactionModel.findById(transactionId).lean();
    if (!doc) return null;
    return toTransactionRecord(doc);
  }

  async findPaginated(
    userId: string,
    filter: TransactionFilterQuery
  ): Promise<PaginatedTransactionsResponse> {
    const query: FilterQuery<TransactionDocument> = { userId };

    if (filter.month) {
      const { start, end } = getUtcMonthBounds(filter.month);
      query.date = { $gte: start, $lt: end };
    }
    if (filter.type) {
      query.type = filter.type;
    }
    if (filter.category) {
      query.category = filter.category;
    }

    const skip = (filter.page - 1) * filter.limit;

    const [docs, totalItems] = await Promise.all([
      TransactionModel.find(query)
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(filter.limit)
        .lean(),
      TransactionModel.countDocuments(query),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / filter.limit));

    return {
      items: docs.map((doc) => toTransactionRecord(doc)),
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
    if (!mongoose.isValidObjectId(transactionId)) {
      return null;
    }

    const updateFields: Record<string, unknown> = {};
    if (input.amount !== undefined) updateFields.amount = input.amount;
    if (input.type !== undefined) updateFields.type = input.type;
    if (input.category !== undefined) updateFields.category = input.category;
    if (input.date !== undefined) updateFields.date = new Date(input.date);
    if (input.note !== undefined) updateFields.note = input.note;

    const updated = await TransactionModel.findByIdAndUpdate(
      transactionId,
      { $set: updateFields },
      { new: true }
    ).lean();

    return updated ? toTransactionRecord(updated) : null;
  }

  async deleteById(transactionId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(transactionId)) {
      return false;
    }
    const result = await TransactionModel.deleteOne({ _id: transactionId });
    return result.deletedCount === 1;
  }

  async getMonthlySummary(userId: string, month: string): Promise<MonthlySummaryResponse> {
    const { start, end } = getUtcMonthBounds(month);

    const rows = await TransactionModel.aggregate<{
      _id: { category: string; type: TransactionType };
      totalAmount: number;
      transactionCount: number;
    }>([
      {
        $match: {
          userId,
          date: { $gte: start, $lt: end },
        },
      },
      {
        $group: {
          _id: { category: "$category", type: "$type" },
          totalAmount: { $sum: "$amount" },
          transactionCount: { $sum: 1 },
        },
      },
      {
        $sort: { totalAmount: -1 },
      },
    ]);

    let totalIncome = 0;
    let totalExpense = 0;

    const categoryBreakdown: CategorySummaryItem[] = rows.map((row) => {
      const roundedAmount = Number(row.totalAmount.toFixed(2));
      if (row._id.type === "income") {
        totalIncome += roundedAmount;
      } else {
        totalExpense += roundedAmount;
      }
      return {
        category: row._id.category,
        type: row._id.type,
        totalAmount: roundedAmount,
        transactionCount: row.transactionCount,
      };
    });

    totalIncome = Number(totalIncome.toFixed(2));
    totalExpense = Number(totalExpense.toFixed(2));

    return {
      month,
      totalIncome,
      totalExpense,
      balance: Number((totalIncome - totalExpense).toFixed(2)),
      categoryBreakdown,
    };
  }

  async getAdminStats(): Promise<AdminTransactionStats> {
    const [totalsRows, recentDocs] = await Promise.all([
      TransactionModel.aggregate<{
        _id: TransactionType;
        totalAmount: number;
        count: number;
      }>([
        {
          $group: {
            _id: "$type",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      TransactionModel.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .select("_id userId amount type category date")
        .lean(),
    ]);

    let totalIncomeVolume = 0;
    let totalExpenseVolume = 0;
    let totalTransactions = 0;

    for (const row of totalsRows) {
      totalTransactions += row.count;
      if (row._id === "income") {
        totalIncomeVolume = Number(row.totalAmount.toFixed(2));
      } else {
        totalExpenseVolume = Number(row.totalAmount.toFixed(2));
      }
    }

    return {
      totalTransactions,
      totalIncomeVolume,
      totalExpenseVolume,
      netPlatformVolume: Number((totalIncomeVolume - totalExpenseVolume).toFixed(2)),
      recentTransactions: recentDocs.map((doc) => ({
        id: doc._id.toString(),
        userId: doc.userId,
        amount: doc.amount,
        type: doc.type,
        category: doc.category,
        date: doc.date.toISOString(),
      })),
    };
  }
}
