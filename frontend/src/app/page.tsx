"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  CreateTransactionInput,
  MonthlySummaryResponse,
  NotificationRecord,
  PaginationMeta,
  TransactionRecord,
  TransactionType,
} from "@fintrack/shared-contracts";
import { IndianRupee, LogOut, Plus, ShieldCheck } from "lucide-react";
import { ExpenseCategoryChart } from "@/components/dashboard/ExpenseCategoryChart";
import { MonthlySummaryCards } from "@/components/dashboard/MonthlySummaryCards";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { TransactionTable } from "@/components/transactions/TransactionTable";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { Button, Input } from "@/components/ui/primitives";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useNotificationSocket } from "@/hooks/useNotificationSocket";
import { ApiClientError, fintrackApi } from "@/lib/api-client";
import { formatInr, getCurrentMonthKey } from "@/lib/utils";

export default function DashboardPage() {
  const router = useRouter();
  const { user, isCheckingSession, logout } = useAuthSession();

  const [dashboardMonth, setDashboardMonth] = useState<string>(() => getCurrentMonthKey());
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummaryResponse | null>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(true);

  const [ledgerFilters, setLedgerFilters] = useState<{
    month: string;
    type: "" | TransactionType;
    category: string;
    page: number;
  }>({
    month: "",
    type: "",
    category: "",
    page: 1,
  });

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [isTransactionsLoading, setIsTransactionsLoading] = useState(true);

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [expenseAlertThreshold, setExpenseAlertThreshold] = useState(10000);

  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionRecord | null>(null);
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const alertPollTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = alertPollTimersRef.current;
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const loadSummary = useCallback(async (monthKey: string) => {
    setIsSummaryLoading(true);
    try {
      const summaryResponse = await fintrackApi.getMonthlySummary(monthKey);
      setMonthlySummary(summaryResponse.summary);
    } catch (error) {
      setDashboardError(
        error instanceof ApiClientError ? error.message : "Failed to load monthly summary"
      );
    } finally {
      setIsSummaryLoading(false);
    }
  }, []);

  const loadTransactions = useCallback(async (activeFilters: typeof ledgerFilters) => {
    setIsTransactionsLoading(true);
    try {
      const ledgerPage = await fintrackApi.listTransactions({
        month: activeFilters.month || undefined,
        type: activeFilters.type || undefined,
        category: activeFilters.category || undefined,
        page: activeFilters.page,
        limit: 8,
      });
      setTransactions(ledgerPage.items);
      setPagination(ledgerPage.pagination);
    } catch (error) {
      setDashboardError(
        error instanceof ApiClientError ? error.message : "Failed to load transactions"
      );
    } finally {
      setIsTransactionsLoading(false);
    }
  }, []);

  const loadNotificationsAndThreshold = useCallback(async () => {
    try {
      const [alertsPage, thresholdConfig] = await Promise.all([
        fintrackApi.listNotifications(false),
        fintrackApi.getThreshold(),
      ]);
      setNotifications(alertsPage.items);
      setUnreadCount(alertsPage.unreadCount);
      setExpenseAlertThreshold(thresholdConfig.settings.expenseAlertThreshold);
    } catch {
      // Notification errors shouldn't block main ledger rendering
    }
  }, []);

  const handleRealtimeNotification = useCallback(
    (incomingNotification: NotificationRecord, nextUnreadCount: number) => {
      setNotifications((prev) => {
        if (prev.some((existing) => existing.id === incomingNotification.id)) {
          return prev;
        }
        return [incomingNotification, ...prev];
      });
      setUnreadCount(nextUnreadCount);
    },
    []
  );

  const handleRealtimeUnreadCount = useCallback((nextUnreadCount: number) => {
    setUnreadCount(nextUnreadCount);
  }, []);

  useNotificationSocket({
    enabled: Boolean(user),
    onNotificationCreated: handleRealtimeNotification,
    onUnreadCountChanged: handleRealtimeUnreadCount,
  });

  useEffect(() => {
    if (!isCheckingSession && !user) {
      router.replace("/login");
    }
  }, [isCheckingSession, user, router]);

  useEffect(() => {
    if (!user) return;
    void loadSummary(dashboardMonth);
  }, [user, dashboardMonth, loadSummary]);

  useEffect(() => {
    if (!user) return;
    void loadTransactions(ledgerFilters);
  }, [user, ledgerFilters, loadTransactions]);

  useEffect(() => {
    if (!user) return;
    void loadNotificationsAndThreshold();
  }, [user, loadNotificationsAndThreshold]);

  async function handleSaveTransaction(values: CreateTransactionInput, transactionId?: string) {
    if (transactionId) {
      await fintrackApi.updateTransaction(transactionId, values);
    } else {
      await fintrackApi.createTransaction(values);
    }

    await Promise.all([loadSummary(dashboardMonth), loadTransactions(ledgerFilters)]);

    // Poll briefly when a new high-value expense is created so the async RabbitMQ alert appears
    if (!transactionId && values.type === "expense" && values.amount > expenseAlertThreshold) {
      for (const delayMs of [1000, 3000]) {
        const timerId = window.setTimeout(() => {
          void loadNotificationsAndThreshold();
        }, delayMs);
        alertPollTimersRef.current.push(timerId);
      }
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTransaction) return;
    setIsDeleting(true);
    try {
      await fintrackApi.deleteTransaction(deletingTransaction.id);
      setDeletingTransaction(null);
      const isLastItemOnPage = transactions.length === 1 && ledgerFilters.page > 1;
      if (isLastItemOnPage) {
        await loadSummary(dashboardMonth);
        setLedgerFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }));
      } else {
        await Promise.all([loadSummary(dashboardMonth), loadTransactions(ledgerFilters)]);
      }
    } catch (error) {
      setDashboardError(
        error instanceof ApiClientError ? error.message : "Failed to delete transaction"
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleMarkRead(id: string) {
    await fintrackApi.markNotificationRead(id);
    await loadNotificationsAndThreshold();
  }

  async function handleUpdateThreshold(nextThreshold: number) {
    const thresholdResponse = await fintrackApi.updateThreshold({
      expenseAlertThreshold: nextThreshold,
    });
    setExpenseAlertThreshold(thresholdResponse.settings.expenseAlertThreshold);
  }

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  if (isCheckingSession || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f7fa]">
        <p className="text-sm font-medium text-[#5b6478]">Loading FinTrack workspace...</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f7fa]">
      <header className="sticky top-0 z-30 border-b border-[#e7e9ef] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#060d20] text-[#f3b131]">
              <IndianRupee className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-[#0f1b36]">FinTrack</span>
              <p className="hidden text-xs text-[#5b6478] sm:block">Welcome, {user.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user.role === "ADMIN" && (
              <Link
                href="/admin"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#cfd5e3] bg-white px-3.5 text-sm font-medium text-[#1d315f] transition-colors hover:bg-[#eff1f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d315f]"
              >
                <ShieldCheck className="h-4 w-4 text-[#f3b131]" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              threshold={expenseAlertThreshold}
              onRefresh={loadNotificationsAndThreshold}
              onMarkRead={handleMarkRead}
              onUpdateThreshold={handleUpdateThreshold}
            />
            <Button
              size="sm"
              variant="accent"
              onClick={() => {
                setEditingTransaction(null);
                setIsModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Add Transaction</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleLogout()}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden md:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {dashboardError && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{dashboardError}</span>
            <button
              type="button"
              onClick={() => setDashboardError(null)}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <section className="rounded-3xl bg-gradient-to-br from-[#060d20] via-[#0f1b36] to-[#1d315f] p-6 text-[#f7f4ec] shadow-[0_24px_60px_-28px_rgba(6,13,32,0.55)] sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-[#f7f4ec]">
                Monthly Overview
              </h1>
              <p className="inline-flex items-center rounded-full border border-[#f3b131]/35 bg-[#f3b131]/15 px-3 py-1 text-xs font-medium text-[#fdf4e1]">
                Expense alerts trigger for single transactions above {formatInr(expenseAlertThreshold)}
              </p>
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2 backdrop-blur">
              <label htmlFor="dashboard-month" className="text-xs font-medium text-[#f7f4ec]/85">
                Summary month:
              </label>
              <Input
                id="dashboard-month"
                type="month"
                value={dashboardMonth}
                onChange={(e) => {
                  if (e.target.value) setDashboardMonth(e.target.value);
                }}
                className="w-auto min-h-9 rounded-xl border-white/25 bg-white px-2.5 py-1 text-sm text-[#0f1b36]"
              />
            </div>
          </div>
        </section>

        <MonthlySummaryCards
          month={dashboardMonth}
          summary={monthlySummary}
          isLoading={isSummaryLoading}
        />

        <ExpenseCategoryChart
          month={dashboardMonth}
          summary={monthlySummary}
          isLoading={isSummaryLoading}
        />

        <TransactionTable
          transactions={transactions}
          pagination={pagination}
          filters={ledgerFilters}
          isLoading={isTransactionsLoading}
          onFilterChange={(patch) => setLedgerFilters((prev) => ({ ...prev, ...patch }))}
          onEdit={(tx) => {
            setEditingTransaction(tx);
            setIsModalOpen(true);
          }}
          onDelete={(tx) => setDeletingTransaction(tx)}
        />
      </main>

      <TransactionFormModal
        open={isModalOpen}
        editingTransaction={editingTransaction}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTransaction(null);
        }}
        onSave={handleSaveTransaction}
      />

      <ModalDialog
        open={Boolean(deletingTransaction)}
        onClose={() => setDeletingTransaction(null)}
        titleId="delete-tx-title"
        title="Delete Transaction?"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to delete this{" "}
            <strong className="text-slate-900">{deletingTransaction?.category}</strong>{" "}
            {deletingTransaction?.type} of{" "}
            <strong className="text-slate-900">
              {deletingTransaction ? formatInr(deletingTransaction.amount) : ""}
            </strong>
            ? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setDeletingTransaction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
