"use client";

import type { MonthlySummaryResponse } from "@fintrack/shared-contracts";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { formatInr, formatMonthLabel } from "@/lib/utils";

interface ExpenseCategoryChartProps {
  month: string;
  summary: MonthlySummaryResponse | null;
  isLoading: boolean;
}

const EXPENSE_PALETTE = [
  "#0f766e",
  "#0284c7",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#059669",
  "#db2777",
  "#475569",
];

export function ExpenseCategoryChart({
  month,
  summary,
  isLoading,
}: ExpenseCategoryChartProps) {
  const expenseItems = (summary?.categoryBreakdown ?? [])
    .filter((item) => item.type === "expense")
    .map((item) => ({
      category: item.category,
      amount: item.totalAmount,
      count: item.transactionCount,
    }));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle>Expenses by Category</CardTitle>
          <p className="text-sm text-slate-500">
            Category breakdown for {formatMonthLabel(month)}
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex h-72 items-center justify-center text-sm text-slate-500">
            Loading category breakdown...
          </div>
        ) : expenseItems.length === 0 ? (
          <div className="flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              No expenses recorded for {formatMonthLabel(month)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add an expense transaction to visualize category spending.
            </p>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={expenseItems}
                margin={{ top: 10, right: 16, left: 8, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="category"
                  tick={{ fontSize: 12, fill: "#475569" }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#475569" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: number) => [formatInr(value), "Total Spent"]}
                  contentStyle={{
                    borderRadius: "0.75rem",
                    borderColor: "#cbd5e1",
                    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {expenseItems.map((entry, idx) => (
                    <Cell
                      key={entry.category}
                      fill={EXPENSE_PALETTE[idx % EXPENSE_PALETTE.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
