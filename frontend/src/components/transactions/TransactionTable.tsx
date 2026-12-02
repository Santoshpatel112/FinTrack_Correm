"use client";

import {
  TRANSACTION_CATEGORIES,
  type PaginationMeta,
  type TransactionRecord,
  type TransactionType,
} from "@fintrack/shared-contracts";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { formatDisplayDate, formatInr } from "@/lib/utils";

interface TransactionFiltersState {
  month: string;
  type: "" | TransactionType;
  category: string;
  page: number;
}

interface TransactionTableProps {
  transactions: TransactionRecord[];
  pagination: PaginationMeta | null;
  filters: TransactionFiltersState;
  isLoading: boolean;
  onFilterChange: (patch: Partial<TransactionFiltersState>) => void;
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (tx: TransactionRecord) => void;
}

export function TransactionTable({
  transactions,
  pagination,
  filters,
  isLoading,
  onFilterChange,
  onEdit,
  onDelete,
}: TransactionTableProps) {
  return (
    <Card>
      <CardHeader className="gap-4 border-b border-[#e7e9ef] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle id="transactions-table-title">Transactions</CardTitle>
            <p className="text-sm text-slate-500">
              Filter by month, type, or category across your ledger
            </p>
          </div>
          <div className="flex items-center gap-3">
            {(filters.month || filters.type || filters.category) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onFilterChange({ month: "", type: "", category: "", page: 1 })}
              >
                Reset filters
              </Button>
            )}
            {pagination && (
              <span className="text-xs font-medium text-slate-500">
                {pagination.totalItems} {pagination.totalItems === 1 ? "entry" : "entries"}
              </span>
            )}
          </div>
        </div>

        <search aria-label="Filter transactions">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="filter-month" className="block text-xs font-medium text-slate-600">
                Month
              </label>
              <Input
                id="filter-month"
                type="month"
                value={filters.month}
                onChange={(e) => onFilterChange({ month: e.target.value, page: 1 })}
                className="min-h-10 py-1.5 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-type" className="block text-xs font-medium text-slate-600">
                Type
              </label>
              <Select
                id="filter-type"
                value={filters.type}
                onChange={(e) =>
                  onFilterChange({
                    type: e.target.value as "" | TransactionType,
                    page: 1,
                  })
                }
                className="min-h-10 py-1.5 text-sm"
              >
                <option value="">All types</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600">
                Category
              </label>
              <Select
                id="filter-category"
                value={filters.category}
                onChange={(e) => onFilterChange({ category: e.target.value, page: 1 })}
                className="min-h-10 py-1.5 text-sm"
              >
                <option value="">All categories</option>
                {TRANSACTION_CATEGORIES.map((categoryName) => (
                  <option key={categoryName} value={categoryName}>
                    {categoryName}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </search>
      </CardHeader>

      <CardContent className="pt-4">
        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading transactions...
          </div>
        ) : transactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No matching transactions found</p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting your filters or add a new transaction.
            </p>
          </div>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="transactions-table-title"
              className="table-wrapper"
            >
              <table className="fintrack-table text-left text-sm">
                <thead className="bg-[#f6f7fa] text-xs font-semibold uppercase tracking-wide text-[#5b6478]">
                  <tr>
                    <th className="border-b border-[#e7e9ef] px-3 py-3">Date</th>
                    <th className="border-b border-[#e7e9ef] px-3 py-3">Category</th>
                    <th className="border-b border-[#e7e9ef] px-3 py-3">Type</th>
                    <th className="border-b border-[#e7e9ef] px-3 py-3">Note</th>
                    <th className="border-b border-[#e7e9ef] px-3 py-3 text-right">Amount</th>
                    <th className="border-b border-[#e7e9ef] px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e9ef]">
                  {transactions.map((transaction) => (
                    <tr key={transaction.id} className="hover:bg-slate-50/70">
                      <td data-label="Date" className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {formatDisplayDate(transaction.date)}
                      </td>
                      <td data-label="Category" className="px-3 py-3 font-medium text-slate-900">
                        {transaction.category}
                      </td>
                      <td data-label="Type" className="px-3 py-3">
                        <Badge variant={transaction.type === "income" ? "income" : "expense"}>
                          {transaction.type}
                        </Badge>
                      </td>
                      <td data-label="Note" className="max-w-xs truncate px-3 py-3 text-slate-600">
                        {transaction.note || "—"}
                      </td>
                      <td
                        data-label="Amount"
                        className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${
                          transaction.type === "income" ? "text-emerald-700" : "text-slate-900"
                        }`}
                      >
                        {transaction.type === "income" ? "+" : "-"}
                        {formatInr(transaction.amount)}
                      </td>
                      <td data-label="Actions" className="whitespace-nowrap px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(transaction)}
                            aria-label={`Edit ${transaction.category} transaction`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(transaction)}
                            aria-label={`Delete ${transaction.category} transaction`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination && pagination.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-600">
                  Page {pagination.page} of {pagination.totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!pagination.hasPreviousPage}
                    onClick={() => onFilterChange({ page: pagination.page - 1 })}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!pagination.hasNextPage}
                    onClick={() => onFilterChange({ page: pagination.page + 1 })}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
