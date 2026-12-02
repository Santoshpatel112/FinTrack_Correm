"use client";

import { useEffect, useRef, useState } from "react";
import type { NotificationRecord } from "@fintrack/shared-contracts";
import { Bell, CheckCheck, SlidersHorizontal } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui/primitives";
import { formatDisplayDate, formatInr } from "@/lib/utils";

interface NotificationBellProps {
  notifications: NotificationRecord[];
  unreadCount: number;
  threshold: number;
  onRefresh: () => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onUpdateThreshold: (nextThreshold: number) => Promise<void>;
}

export function NotificationBell({
  notifications,
  unreadCount,
  threshold,
  onRefresh,
  onMarkRead,
  onUpdateThreshold,
}: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [thresholdInput, setThresholdInput] = useState(String(threshold));
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);
  const [thresholdStatus, setThresholdStatus] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isOpen]);

  async function handleThresholdSubmit(event: React.FormEvent) {
    event.preventDefault();
    const numeric = Number(thresholdInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setThresholdStatus("Please enter a valid positive INR amount.");
      return;
    }

    setIsSavingThreshold(true);
    setThresholdStatus(null);
    try {
      await onUpdateThreshold(numeric);
      setThresholdStatus("Threshold updated");
    } catch {
      setThresholdStatus("Failed to update threshold");
    } finally {
      setIsSavingThreshold(false);
    }
  }

  function togglePanel() {
    const nextOpen = !isOpen;
    setThresholdInput(String(threshold));
    setThresholdStatus(null);
    setIsOpen(nextOpen);
    if (nextOpen) {
      void onRefresh();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={togglePanel}
        aria-expanded={isOpen}
        aria-label={`Notifications, ${unreadCount} unread`}
        className="relative"
      >
        <Bell className="h-4 w-4" />
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
            {unreadCount}
          </span>
        )}
      </Button>

      {isOpen && (
        <div
          role="region"
          aria-label="Expense notifications and threshold settings"
          className="absolute right-0 z-40 mt-2 w-[min(92vw,24rem)] rounded-2xl border border-[#e7e9ef] bg-white shadow-[0_24px_60px_-20px_rgba(15,27,54,0.45)]"
        >
          <div className="border-b border-[#e7e9ef] bg-[#f6f7fa] p-4 rounded-t-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0f1b36]">Expense Alerts</h2>
              <Badge variant={unreadCount > 0 ? "alert" : "neutral"}>
                {unreadCount} unread
              </Badge>
            </div>

            <form onSubmit={handleThresholdSubmit} className="mt-3 space-y-2">
              <label
                htmlFor="expense-threshold"
                className="flex items-center gap-1.5 text-xs font-medium text-[#334155]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#1d315f]" />
                Single-Expense Alert Threshold (INR)
              </label>
              <div className="flex gap-2">
                <Input
                  id="expense-threshold"
                  name="expenseAlertThreshold"
                  type="number"
                  min={1}
                  step="any"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="min-h-9 py-1 text-sm"
                />
                <Button type="submit" size="sm" disabled={isSavingThreshold}>
                  {isSavingThreshold ? "Saving..." : "Save"}
                </Button>
              </div>
              {thresholdStatus && (
                <p aria-live="polite" className="text-xs text-teal-700">
                  {thresholdStatus}
                </p>
              )}
            </form>
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No threshold alerts yet. Expenses above {formatInr(threshold)} trigger an alert.
              </div>
            ) : (
              notifications.map((alertItem) => (
                <div
                  key={alertItem.id}
                  className={`p-3.5 transition-colors ${
                    alertItem.isRead ? "bg-white" : "bg-[#fdf4e1]/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-900">{alertItem.title}</p>
                      <p className="text-xs text-slate-600">{alertItem.message}</p>
                      <p className="text-[11px] text-slate-400">
                        {alertItem.category} · {formatDisplayDate(alertItem.occurredAt)}
                      </p>
                    </div>
                    {!alertItem.isRead && (
                      <button
                        type="button"
                        onClick={() => void onMarkRead(alertItem.id)}
                        aria-label={`Mark notification ${alertItem.title} as read`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-teal-700" />
                        Read
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
