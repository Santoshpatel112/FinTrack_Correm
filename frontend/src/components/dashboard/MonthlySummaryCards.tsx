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
      cardClass: "",
      labelClass: "text-[#5b6478]",
      subtitleClass: "text-[#5b6478]",
      iconContainerClass: "bg-emerald-50 text-emerald-700 border border-emerald-200/70",
      valueClass: "text-[#0f1b36]",
    },
    {
      id: "expense",
      label: "Total Expense",
      amount: totalExpense,
      subtitle: monthLabel,
      icon: ArrowDownRight,
      cardClass: "",
      labelClass: "text-[#5b6478]",
      subtitleClass: "text-[#5b6478]",
      iconContainerClass: "bg-[#fdf4e1] text-[#9a5800] border border-[#f3b131]/40",
      valueClass: "text-[#0f1b36]",
    },
    {
      id: "balance",
      label: "Net Balance",
      amount: netBalance,
      subtitle: "Income minus Expenses",
      icon: Wallet,
      cardClass: "bg-[#1d315f] border-[#1d315f] text-[#f7f4ec]",
      labelClass: "text-[#f7f4ec]/80",
      subtitleClass: "text-[#f7f4ec]/70",
      iconContainerClass: "bg-[#f3b131] text-[#0b1630]",
      valueClass: netBalance >= 0 ? "text-white" : "text-[#f3b131]",
    },
  ];

  return (
    <section aria-label="Monthly financial summary" className="grid gap-4 sm:grid-cols-3">
      {summaryCards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.id} className={card.cardClass}>
            <article>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className={`text-sm font-medium ${card.labelClass}`}>{card.label}</span>
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.iconContainerClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
                <p className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${card.valueClass}`}>
                  {isLoading ? "Loading..." : formatInr(card.amount)}
                </p>
                <p className={`mt-1 text-xs ${card.subtitleClass}`}>{card.subtitle}</p>
              </CardContent>
            </article>
          </Card>
        );
      })}
    </section>
  );
}
