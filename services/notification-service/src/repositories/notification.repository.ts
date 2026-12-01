import mongoose, { type FilterQuery } from "mongoose";
import type {
  AdminNotificationStats,
  NotificationQuery,
  NotificationRecord,
  NotificationsListResponse,
  ThresholdSettings,
} from "@fintrack/shared-contracts";
import { NotificationModel, type NotificationDocument } from "../models/notification.model";
import { ProcessedEventModel } from "../models/processed-event.model";
import { ThresholdSettingModel } from "../models/threshold-setting.model";

export interface CreateNotificationInput {
  userId: string;
  transactionId: string;
  eventId: string;
  title: string;
  message: string;
  amount: number;
  thresholdAtTrigger: number;
  category: string;
  occurredAt: Date;
}

export interface INotificationRepository {
  hasProcessedEvent(eventId: string): Promise<boolean>;
  markEventProcessed(eventId: string): Promise<void>;
  createNotification(input: CreateNotificationInput): Promise<NotificationRecord>;
  listNotifications(userId: string, query: NotificationQuery): Promise<NotificationsListResponse>;
  countUnread(userId: string): Promise<number>;
  findNotificationById(notificationId: string): Promise<NotificationRecord | null>;
  markAsRead(notificationId: string): Promise<NotificationRecord | null>;
  getThreshold(userId: string): Promise<ThresholdSettings | null>;
  upsertThreshold(userId: string, expenseAlertThreshold: number): Promise<ThresholdSettings>;
  getAdminStats(): Promise<AdminNotificationStats>;
}

function toNotificationRecord(doc: {
  _id: mongoose.Types.ObjectId | string;
  userId: string;
  transactionId: string;
  title: string;
  message: string;
  amount: number;
  thresholdAtTrigger: number;
  category: string;
  isRead: boolean;
  readAt?: Date;
  occurredAt: Date;
  createdAt: Date;
}): NotificationRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    transactionId: doc.transactionId,
    title: doc.title,
    message: doc.message,
    amount: doc.amount,
    thresholdAtTrigger: doc.thresholdAtTrigger,
    category: doc.category,
    isRead: doc.isRead,
    ...(doc.readAt ? { readAt: doc.readAt.toISOString() } : {}),
    occurredAt: doc.occurredAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export class MongooseNotificationRepository implements INotificationRepository {
  async hasProcessedEvent(eventId: string): Promise<boolean> {
    const existing = await ProcessedEventModel.exists({ eventId });
    return existing !== null;
  }

  async markEventProcessed(eventId: string): Promise<void> {
    await ProcessedEventModel.updateOne(
      { eventId },
      { $setOnInsert: { eventId, processedAt: new Date() } },
      { upsert: true }
    );
  }

  async createNotification(input: CreateNotificationInput): Promise<NotificationRecord> {
    const doc = await NotificationModel.create({
      ...input,
      isRead: false,
    });
    return toNotificationRecord(doc);
  }

  async listNotifications(
    userId: string,
    query: NotificationQuery
  ): Promise<NotificationsListResponse> {
    const filter: FilterQuery<NotificationDocument> = { userId };
    if (query.unreadOnly) {
      filter.isRead = false;
    }

    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems, unreadCount] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      NotificationModel.countDocuments(filter),
      NotificationModel.countDocuments({ userId, isRead: false }),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / query.limit));

    return {
      items: docs.map((doc) => toNotificationRecord(doc)),
      unreadCount,
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages,
      },
    };
  }

  async countUnread(userId: string): Promise<number> {
    return NotificationModel.countDocuments({ userId, isRead: false });
  }

  async findNotificationById(notificationId: string): Promise<NotificationRecord | null> {
    if (!mongoose.isValidObjectId(notificationId)) {
      return null;
    }
    const doc = await NotificationModel.findById(notificationId).lean();
    return doc ? toNotificationRecord(doc) : null;
  }

  async markAsRead(notificationId: string): Promise<NotificationRecord | null> {
    if (!mongoose.isValidObjectId(notificationId)) {
      return null;
    }
    const doc = await NotificationModel.findByIdAndUpdate(
      notificationId,
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? toNotificationRecord(doc) : null;
  }

  async getThreshold(userId: string): Promise<ThresholdSettings | null> {
    const doc = await ThresholdSettingModel.findOne({ userId }).lean();
    if (!doc) return null;
    return {
      userId: doc.userId,
      expenseAlertThreshold: doc.expenseAlertThreshold,
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async upsertThreshold(
    userId: string,
    expenseAlertThreshold: number
  ): Promise<ThresholdSettings> {
    const doc = await ThresholdSettingModel.findOneAndUpdate(
      { userId },
      { $set: { expenseAlertThreshold } },
      { new: true, upsert: true }
    ).lean();

    return {
      userId: doc.userId,
      expenseAlertThreshold: doc.expenseAlertThreshold,
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async getAdminStats(): Promise<AdminNotificationStats> {
    const [totalAlerts, unreadAlerts, recentDocs] = await Promise.all([
      NotificationModel.countDocuments({}),
      NotificationModel.countDocuments({ isRead: false }),
      NotificationModel.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .select("_id userId amount category title isRead createdAt")
        .lean(),
    ]);

    return {
      totalAlerts,
      unreadAlerts,
      recentAlerts: recentDocs.map((doc) => ({
        id: doc._id.toString(),
        userId: doc.userId,
        amount: doc.amount,
        category: doc.category,
        title: doc.title,
        isRead: doc.isRead,
        createdAt: doc.createdAt.toISOString(),
      })),
    };
  }
}
