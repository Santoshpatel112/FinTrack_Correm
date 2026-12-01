import type {
  ExpenseCreatedEvent,
  NotificationQuery,
  NotificationRecord,
  NotificationsListResponse,
  ThresholdSettings,
} from "@fintrack/shared-contracts";
import type { NotificationEnv } from "../config/env";
import { logger } from "../config/logger";
import type { INotificationRepository } from "../repositories/notification.repository";
import { AppError } from "../utils/app-error";

export class NotificationService {
  constructor(
    private readonly repository: INotificationRepository,
    private readonly env: NotificationEnv
  ) {}

  async getThreshold(userId: string): Promise<ThresholdSettings> {
    const existing = await this.repository.getThreshold(userId);
    if (existing) {
      return existing;
    }
    return {
      userId,
      expenseAlertThreshold: this.env.DEFAULT_EXPENSE_THRESHOLD,
      updatedAt: new Date(0).toISOString(),
    };
  }

  async updateThreshold(
    userId: string,
    expenseAlertThreshold: number
  ): Promise<ThresholdSettings> {
    return this.repository.upsertThreshold(userId, expenseAlertThreshold);
  }

  async listNotifications(
    userId: string,
    query: NotificationQuery
  ): Promise<NotificationsListResponse> {
    return this.repository.listNotifications(userId, query);
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<NotificationRecord> {
    const existing = await this.repository.findNotificationById(notificationId);
    if (!existing) {
      throw new AppError(404, "Notification not found");
    }
    if (existing.userId !== userId) {
      throw new AppError(403, "You do not have permission to update this notification");
    }

    if (existing.isRead) {
      return existing;
    }

    const updated = await this.repository.markAsRead(notificationId);
    if (!updated) {
      throw new AppError(404, "Notification not found");
    }
    return updated;
  }

  async processExpenseCreatedEvent(
    event: ExpenseCreatedEvent,
    requestId?: string
  ): Promise<{ alerted: boolean; duplicate: boolean }> {
    const alreadyProcessed = await this.repository.hasProcessedEvent(event.eventId);
    if (alreadyProcessed) {
      logger.info(
        { requestId, eventId: event.eventId, transactionId: event.transactionId },
        "Skipping duplicate expense.created event"
      );
      return { alerted: false, duplicate: true };
    }

    const thresholdSettings = await this.getThreshold(event.userId);
    const threshold = thresholdSettings.expenseAlertThreshold;

    // Alert only when a single expense strictly crosses the user's configured threshold
    if (event.amount > threshold) {
      const formattedAmount = event.amount.toLocaleString("en-IN");
      const formattedThreshold = threshold.toLocaleString("en-IN");

      await this.repository.createNotification({
        userId: event.userId,
        transactionId: event.transactionId,
        eventId: event.eventId,
        title: `High Expense Alert: ₹${formattedAmount}`,
        message: `Your ${event.category} expense of ₹${formattedAmount} crossed your ₹${formattedThreshold} alert threshold.`,
        amount: event.amount,
        thresholdAtTrigger: threshold,
        category: event.category,
        occurredAt: new Date(event.occurredAt),
      });

      await this.repository.markEventProcessed(event.eventId);

      logger.info(
        {
          requestId,
          eventId: event.eventId,
          userId: event.userId,
          amount: event.amount,
          threshold,
        },
        "Created expense threshold alert notification"
      );
      return { alerted: true, duplicate: false };
    }

    await this.repository.markEventProcessed(event.eventId);
    return { alerted: false, duplicate: false };
  }
}
