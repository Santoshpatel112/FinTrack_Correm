import { z } from "zod";

export const updateThresholdSchema = z.object({
  expenseAlertThreshold: z
    .number({ invalid_type_error: "Threshold must be a number" })
    .positive("Expense alert threshold must be greater than 0")
    .max(100_000_000, "Threshold exceeds maximum allowed limit"),
});

export const notificationQuerySchema = z.object({
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type UpdateThresholdInput = z.infer<typeof updateThresholdSchema>;
export type NotificationQuery = z.infer<typeof notificationQuerySchema>;

export interface NotificationRecord {
  id: string;
  userId: string;
  transactionId: string;
  title: string;
  message: string;
  amount: number;
  thresholdAtTrigger: number;
  category: string;
  isRead: boolean;
  readAt?: string;
  occurredAt: string;
  createdAt: string;
}

export interface ThresholdSettings {
  userId: string;
  expenseAlertThreshold: number;
  updatedAt: string;
}

export interface NotificationsListResponse {
  items: NotificationRecord[];
  unreadCount: number;
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export const NOTIFICATION_SOCKET_EVENTS = {
  CREATED: "notification:created",
  UNREAD_COUNT: "notification:unread_count",
} as const;

export interface NotificationCreatedSocketPayload {
  notification: NotificationRecord;
  unreadCount: number;
}

export interface UnreadCountSocketPayload {
  unreadCount: number;
}
