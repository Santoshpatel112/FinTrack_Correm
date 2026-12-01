import type { UserProfile } from "./auth.contracts";
import type { TransactionType } from "./transaction.contracts";

export interface AdminTransactionActivity {
  id: string;
  userId: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string;
}

export interface AdminTransactionStats {
  totalTransactions: number;
  totalIncomeVolume: number;
  totalExpenseVolume: number;
  netPlatformVolume: number;
  recentTransactions: AdminTransactionActivity[];
}

export interface AdminAlertActivity {
  id: string;
  userId: string;
  amount: number;
  category: string;
  title: string;
  isRead: boolean;
  createdAt: string;
}

export interface AdminNotificationStats {
  totalAlerts: number;
  unreadAlerts: number;
  recentAlerts: AdminAlertActivity[];
}

export interface AdminUsersResponse {
  users: UserProfile[];
  totalUsers: number;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  users: UserProfile[];
  transactionStats: AdminTransactionStats;
  notificationStats: AdminNotificationStats;
}
