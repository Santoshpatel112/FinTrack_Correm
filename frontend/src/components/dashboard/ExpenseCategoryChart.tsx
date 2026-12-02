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
  "#1d315f",
  "#f3b131",
  "#0f766e",
  "#2563eb",
  "#d97706",
  "#475569",
  "#059669",
  "#be123c",
];

export function ExpenseCategoryChart({
  month,
  summary,
  isLoading,
}: ExpenseCategoryChartProps) {
  const expenseByCategory = (summary?.categoryBreakdown ?? [])
    .filter((categoryTotal) => categoryTotal.type === "expense")
    .map((categoryTotal) => ({
      category: categoryTotal.category,
      amount: categoryTotal.totalAmount,
      count: categoryTotal.transactionCount,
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
        ) : expenseByCategory.length === 0 ? (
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
                data={expenseByCategory}
                margin={{ top: 10, right: 16, left: 8, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e9ef" vertical={false} />
                <XAxis
                  dataKey="category"
                  tick={{ fontSize: 12, fill: "#5b6478" }}
                  axisLine={{ stroke: "#e7e9ef" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#5b6478" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: number) => [formatInr(value), "Total Spent"]}
                  contentStyle={{
                    borderRadius: "1rem",
                    borderColor: "#e7e9ef",
                    boxShadow: "0 20px 45px -20px rgba(15, 27, 54, 0.35)",
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {expenseByCategory.map((categoryPoint, paletteIndex) => (
                    <Cell
                      key={categoryPoint.category}
                      fill={EXPENSE_PALETTE[paletteIndex % EXPENSE_PALETTE.length]}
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
