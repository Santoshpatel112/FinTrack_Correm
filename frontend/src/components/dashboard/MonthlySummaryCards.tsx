"use client";

import type { MonthlySummaryResponse } from "@fintrack/shared-contracts";
import { ArrowDownRight, ArrowUpRight, Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/primitives";
import { formatInr, formatMonthLabel } from "@/lib/utils";

interface MonthlySummaryCardsProps {
  month: string;
  summary: MonthlySummaryResponse | null;
  isLoading: boolean;
}

export function MonthlySummaryCards({ month, summary, isLoading }: MonthlySummaryCardsProps) {
  const totalIncome = summary?.totalIncome ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  const balance = summary?.balance ?? 0;
  const monthLabel = formatMonthLabel(month);

  return (
    <section aria-label="Monthly financial summary" className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total Income</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {isLoading ? "Loading..." : formatInr(totalIncome)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{monthLabel}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total Expense</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
              <ArrowDownRight className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {isLoading ? "Loading..." : formatInr(totalExpense)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{monthLabel}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Net Balance</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Wallet className="h-5 w-5" />
            </span>
          </div>
          <p
            className={`mt-3 text-2xl font-bold tracking-tight ${
              balance >= 0 ? "text-teal-800" : "text-red-700"
            }`}
          >
            {isLoading ? "Loading..." : formatInr(balance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Income minus Expenses</p>
        </CardContent>
      </Card>
    </section>
  );
}
