import { z } from "zod";

export const TRANSACTION_TYPES = ["income", "expense"] as const;

export const TRANSACTION_CATEGORIES = [
  "Salary",
  "Freelance",
  "Investments",
  "Food & Dining",
  "Rent & Housing",
  "Transport",
  "Utilities",
  "Shopping",
  "Healthcare",
  "Entertainment",
  "Travel",
  "Education",
  "Other",
] as const;

export const MONTH_FORMAT_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const transactionTypeSchema = z.enum(TRANSACTION_TYPES);

export const createTransactionSchema = z.object({
  amount: z
    .number({ invalid_type_error: "Amount must be a number" })
    .positive("Amount must be greater than 0")
    .max(100_000_000, "Amount exceeds maximum allowed limit"),
  type: transactionTypeSchema,
  category: z
    .string()
    .trim()
    .min(1, "Category is required")
    .max(60, "Category cannot exceed 60 characters"),
  date: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "Valid ISO date string is required"),
  note: z
    .string()
    .trim()
    .max(500, "Note cannot exceed 500 characters")
    .optional(),
});

export const updateTransactionSchema = createTransactionSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  "At least one field must be provided for update"
);

export const transactionFilterSchema = z.object({
  month: z
    .string()
    .regex(MONTH_FORMAT_REGEX, "Month must be in YYYY-MM format")
    .optional(),
  type: transactionTypeSchema.optional(),
  category: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const monthlySummaryQuerySchema = z.object({
  month: z.string().regex(MONTH_FORMAT_REGEX, "Month must be in YYYY-MM format"),
});

export type TransactionType = z.infer<typeof transactionTypeSchema>;
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type TransactionFilterQuery = z.infer<typeof transactionFilterSchema>;
export type MonthlySummaryQuery = z.infer<typeof monthlySummaryQuerySchema>;

export interface TransactionRecord {
  id: string;
  userId: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedTransactionsResponse {
  items: TransactionRecord[];
  pagination: PaginationMeta;
}

export interface CategorySummaryItem {
  category: string;
  type: TransactionType;
  totalAmount: number;
  transactionCount: number;
}

export interface MonthlySummaryResponse {
  month: string;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  categoryBreakdown: CategorySummaryItem[];
}
