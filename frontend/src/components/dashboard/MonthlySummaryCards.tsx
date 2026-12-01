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
  const netBalance = summary?.balance ?? 0;
  const monthLabel = formatMonthLabel(month);

  const summaryCards = [
    {
      id: "income",
      label: "Total Income",
      amount: totalIncome,
      subtitle: monthLabel,
      icon: ArrowUpRight,
      iconContainerClass: "bg-emerald-50 text-emerald-700",
      valueClass: "text-slate-900",
    },
    {
      id: "expense",
      label: "Total Expense",
      amount: totalExpense,
      subtitle: monthLabel,
      icon: ArrowDownRight,
      iconContainerClass: "bg-rose-50 text-rose-700",
      valueClass: "text-slate-900",
    },
    {
      id: "balance",
      label: "Net Balance",
      amount: netBalance,
      subtitle: "Income minus Expenses",
      icon: Wallet,
      iconContainerClass: "bg-teal-50 text-teal-700",
      valueClass: netBalance >= 0 ? "text-teal-800" : "text-red-700",
    },
  ];

  return (
    <section aria-label="Monthly financial summary" className="grid gap-4 sm:grid-cols-3">
      {summaryCards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.id}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">{card.label}</span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.iconContainerClass}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className={`mt-3 text-2xl font-bold tracking-tight ${card.valueClass}`}>
                {isLoading ? "Loading..." : formatInr(card.amount)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.subtitle}</p>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}
