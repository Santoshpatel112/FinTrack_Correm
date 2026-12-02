"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminOverviewResponse } from "@fintrack/shared-contracts";
import {
  Activity,
  ArrowLeft,
  BellRing,
  IndianRupee,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { useAuthSession } from "@/hooks/useAuthSession";
import { ApiClientError, fintrackApi } from "@/lib/api-client";
import { formatDisplayDate, formatInr } from "@/lib/utils";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isCheckingSession, logout } = useAuthSession();

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await fintrackApi.getAdminOverview();
      setOverview(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.statusCode === 401) {
          router.replace("/login");
          return;
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to load platform administration metrics.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (isCheckingSession) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "ADMIN") {
      setIsLoading(false);
      return;
    }
    void loadOverview();
  }, [isCheckingSession, user, router, loadOverview]);

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  if (isCheckingSession || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-700 border-t-transparent" />
      </div>
    );
  }

  if (user.role !== "ADMIN") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f7fa] px-4">
        <Card className="w-full max-w-md rounded-3xl border-[#f3b131]/50 bg-[#fdf4e1]">
          <CardHeader>
            <div className="flex items-center gap-2 text-[#9a5800]">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Administrator Access Required</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[#334155]">
              Your account ({user.email}) is signed in with the standard USER role and cannot view
              platform-wide administration analytics.
            </p>
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#1d315f] px-4.5 text-sm font-medium text-white hover:bg-[#0f1b36]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Dashboard
              </Link>
              <Button variant="outline" size="md" onClick={() => void handleLogout()}>
                Sign out
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f7fa]">
      <header className="sticky top-0 z-30 border-b border-[#e7e9ef] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#060d20] text-[#f3b131]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-[#0f1b36]">
                FinTrack Admin Console
              </h1>
              <p className="hidden text-xs text-[#5b6478] sm:block">
                Signed in as {user.name} ({user.role})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#cfd5e3] bg-white px-3.5 text-sm font-medium text-[#1d315f] transition-colors hover:bg-[#eff1f5]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">My Ledger</span>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadOverview()}
              disabled={isLoading}
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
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
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{errorMessage}</span>
            <Button variant="ghost" size="sm" onClick={() => setErrorMessage(null)}>
              Dismiss
            </Button>
          </div>
        )}

        <section className="rounded-3xl bg-gradient-to-br from-[#060d20] via-[#0f1b36] to-[#1d315f] p-6 text-[#f7f4ec] shadow-[0_24px_60px_-28px_rgba(6,13,32,0.55)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#f3b131]">
                Governance &amp; Platform Metrics
              </p>
              <p className="mt-1 text-lg font-semibold text-[#f7f4ec]">
                Cross-service overview aggregated through API Gateway
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-[#f3b131]/40 bg-[#f3b131]/15 px-3 py-1 text-xs font-medium text-[#fdf4e1]">
              RBAC Protected · {user.role}
            </span>
          </div>
        </section>

        <section aria-label="Platform key performance indicators" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#5b6478]">
                <span>Registered Users</span>
                <Users className="h-4 w-4 text-[#1d315f]" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#0f1b36]">
                {overview ? overview.totalUsers : "—"}
              </p>
              <p className="mt-1 text-xs text-[#5b6478]">Auth service accounts</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#5b6478]">
                <span>Platform Income</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                {overview ? formatInr(overview.transactionStats.totalIncomeVolume) : "—"}
              </p>
              <p className="mt-1 text-xs text-[#5b6478]">Across all ledgers</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#5b6478]">
                <span>Platform Expenses</span>
                <TrendingDown className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-rose-700">
                {overview ? formatInr(overview.transactionStats.totalExpenseVolume) : "—"}
              </p>
              <p className="mt-1 text-xs text-[#5b6478]">
                {overview ? `${overview.transactionStats.totalTransactions} total entries` : "Transaction entries"}
              </p>
            </CardContent>
          </Card>

          <Card className="bg-[#1d315f] border-[#1d315f] text-[#f7f4ec]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-[#f7f4ec]/80">
                <span>Threshold Alerts</span>
                <BellRing className="h-4 w-4 text-[#f3b131]" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-white">
                {overview ? overview.notificationStats.totalAlerts : "—"}
              </p>
              <p className="mt-1 text-xs text-[#f7f4ec]/75">
                {overview ? `${overview.notificationStats.unreadAlerts} unread platform-wide` : "Unread summary"}
              </p>
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Registered Users</CardTitle>
              <p className="text-xs text-[#5b6478]">
                Sanitized user directory from Auth Service (passwords and tokens omitted)
              </p>
            </div>
            <IndianRupee className="h-4 w-4 text-[#5b6478]" />
          </CardHeader>
          <CardContent className="pt-0">
            <div className="table-wrapper max-h-80 rounded-xl border border-[#e7e9ef]" role="region" aria-label="Registered users table" tabIndex={0}>
              <table className="fintrack-table text-left text-sm">
                <thead className="bg-[#f6f7fa] text-xs uppercase text-[#5b6478]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e9ef] bg-white">
                  {overview?.users.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#f6f7fa]">
                      <td data-label="Name" className="px-4 py-3 font-medium text-[#0f1b36]">
                        {entry.name}
                      </td>
                      <td data-label="Email" className="px-4 py-3 text-[#5b6478]">
                        {entry.email}
                      </td>
                      <td data-label="Role" className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            entry.role === "ADMIN"
                              ? "bg-[#1d315f] text-[#f7f4ec]"
                              : "bg-[#eff1f5] text-[#334155]"
                          }`}
                        >
                          {entry.role ?? "USER"}
                        </span>
                      </td>
                      <td data-label="Joined" className="px-4 py-3 tabular-nums text-[#5b6478]">
                        {formatDisplayDate(entry.createdAt)}
                      </td>
                    </tr>
                  ))}
                  {!isLoading && (!overview || overview.users.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-[#5b6478]">
                        No registered users found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Platform Transactions</CardTitle>
                <p className="text-xs text-[#5b6478]">Latest activity from Transaction Service</p>
              </div>
              <Activity className="h-4 w-4 text-[#5b6478]" />
            </CardHeader>
            <CardContent className="pt-0">
              <div className="table-wrapper max-h-80 rounded-xl border border-[#e7e9ef]" role="region" aria-label="Recent platform transactions" tabIndex={0}>
                <table className="fintrack-table text-left text-sm">
                  <thead className="bg-[#f6f7fa] text-xs uppercase text-[#5b6478]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Category</th>
                      <th className="px-3 py-2.5 font-semibold">Type</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                      <th className="px-3 py-2.5 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e9ef] bg-white">
                    {overview?.transactionStats.recentTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#f6f7fa]">
                        <td data-label="Category" className="px-3 py-2.5 font-medium text-[#0f1b36]">
                          {tx.category}
                        </td>
                        <td data-label="Type" className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                              tx.type === "income"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td data-label="Amount" className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#0f1b36]">
                          {formatInr(tx.amount)}
                        </td>
                        <td data-label="Date" className="px-3 py-2.5 tabular-nums text-[#5b6478]">
                          {formatDisplayDate(tx.date)}
                        </td>
                      </tr>
                    ))}
                    {!isLoading && overview?.transactionStats.recentTransactions.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-[#5b6478]">
                          No transactions recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Notification Activity</CardTitle>
                <p className="text-xs text-[#5b6478]">Latest alerts from Notification Service</p>
              </div>
              <BellRing className="h-4 w-4 text-[#5b6478]" />
            </CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-2.5">
                {overview?.notificationStats.recentAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                      alert.isRead
                        ? "border-[#e7e9ef] bg-white"
                        : "border-[#f3b131]/40 bg-[#fdf4e1]/60"
                    }`}
                  >
                    <div>
                      <p className="font-medium text-[#0f1b36]">{alert.title}</p>
                      <p className="text-xs text-[#5b6478]">
                        {alert.category} · {formatDisplayDate(alert.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-[#0f1b36]">
                        {formatInr(alert.amount)}
                      </p>
                      <span className="text-xs text-[#5b6478]">
                        {alert.isRead ? "Read" : "Unread"}
                      </span>
                    </div>
                  </div>
                ))}
                {!isLoading && overview?.notificationStats.recentAlerts.length === 0 && (
                  <p className="rounded-xl border border-[#e7e9ef] py-8 text-center text-sm text-[#5b6478]">
                    No high-expense alerts emitted yet.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
