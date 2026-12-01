import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import type {
  AdminNotificationStats,
  NotificationQuery,
  NotificationRecord,
  NotificationsListResponse,
  ThresholdSettings,
} from "@fintrack/shared-contracts";
import { createNotificationApp } from "../src/app";
import { loadNotificationEnv } from "../src/config/env";
import type {
  CreateNotificationInput,
  INotificationRepository,
} from "../src/repositories/notification.repository";

class InMemoryNotificationRepository implements INotificationRepository {
  private readonly processedEvents = new Set<string>();
  private readonly notifications = new Map<string, NotificationRecord>();
  private readonly thresholds = new Map<string, ThresholdSettings>();

  async hasProcessedEvent(eventId: string): Promise<boolean> {
    return this.processedEvents.has(eventId);
  }

  async markEventProcessed(eventId: string): Promise<void> {
    this.processedEvents.add(eventId);
  }

  async createNotification(input: CreateNotificationInput): Promise<NotificationRecord> {
    const record: NotificationRecord = {
      id: randomUUID(),
      userId: input.userId,
      transactionId: input.transactionId,
      title: input.title,
      message: input.message,
      amount: input.amount,
      thresholdAtTrigger: input.thresholdAtTrigger,
      category: input.category,
      isRead: false,
      occurredAt: input.occurredAt.toISOString(),
      createdAt: new Date().toISOString(),
    };
    this.notifications.set(record.id, record);
    return record;
  }

  async listNotifications(
    userId: string,
    query: NotificationQuery
  ): Promise<NotificationsListResponse> {
    const allForUser = Array.from(this.notifications.values()).filter((n) => n.userId === userId);
    const unreadCount = allForUser.filter((n) => !n.isRead).length;

    let filtered = allForUser;
    if (query.unreadOnly) {
      filtered = filtered.filter((n) => !n.isRead);
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / query.limit));
    const offset = (query.page - 1) * query.limit;

    return {
      items: filtered.slice(offset, offset + query.limit),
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
    return Array.from(this.notifications.values()).filter(
      (n) => n.userId === userId && !n.isRead
    ).length;
  }

  async findNotificationById(notificationId: string): Promise<NotificationRecord | null> {
    return this.notifications.get(notificationId) ?? null;
  }

  async markAsRead(notificationId: string): Promise<NotificationRecord | null> {
    const existing = this.notifications.get(notificationId);
    if (!existing) return null;
    const updated: NotificationRecord = {
      ...existing,
      isRead: true,
      readAt: new Date().toISOString(),
    };
    this.notifications.set(notificationId, updated);
    return updated;
  }

  async getThreshold(userId: string): Promise<ThresholdSettings | null> {
    return this.thresholds.get(userId) ?? null;
  }

  async upsertThreshold(
    userId: string,
    expenseAlertThreshold: number
  ): Promise<ThresholdSettings> {
    const settings: ThresholdSettings = {
      userId,
      expenseAlertThreshold,
      updatedAt: new Date().toISOString(),
    };
    this.thresholds.set(userId, settings);
    return settings;
  }

  async getAdminStats(): Promise<AdminNotificationStats> {
    const all = Array.from(this.notifications.values());
    return {
      totalAlerts: all.length,
      unreadAlerts: all.filter((n) => !n.isRead).length,
      recentAlerts: all.slice(0, 10).map((n) => ({
        id: n.id,
        userId: n.userId,
        amount: n.amount,
        category: n.category,
        title: n.title,
        isRead: n.isRead,
        createdAt: n.createdAt,
      })),
    };
  }
}

describe("Notification Service API & Event Processing", () => {
  const env = loadNotificationEnv({ NODE_ENV: "test", DEFAULT_EXPENSE_THRESHOLD: "10000" });

  function signUserToken(userId: string) {
    return jwt.sign({ sub: userId, email: "user@fintrack.in", tokenType: "access" }, env.JWT_ACCESS_SECRET, {
      expiresIn: "15m",
    });
  }

  function buildTestApp() {
    const repository = new InMemoryNotificationRepository();
    return createNotificationApp({ env, repository });
  }

  it("GET /health returns service name and ok status", async () => {
    const { app } = buildTestApp();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      service: "notification-service",
      status: "ok",
    });
  });

  it("GET and PUT /settings/threshold manage per-user threshold with Zod validation", async () => {
    const { app } = buildTestApp();
    const token = signUserToken("user-1");

    const defaultRes = await request(app)
      .get("/settings/threshold")
      .set("Authorization", `Bearer ${token}`);
    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.data.settings.expenseAlertThreshold).toBe(10000);

    const invalidRes = await request(app)
      .put("/settings/threshold")
      .set("Authorization", `Bearer ${token}`)
      .send({ expenseAlertThreshold: -500 });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.success).toBe(false);

    const updateRes = await request(app)
      .put("/settings/threshold")
      .set("Authorization", `Bearer ${token}`)
      .send({ expenseAlertThreshold: 5000 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.settings.expenseAlertThreshold).toBe(5000);
  });

  it("creates alert only when single expense crosses threshold and handles duplicates idempotently", async () => {
    const { app, notificationService } = buildTestApp();
    const token = signUserToken("user-1");

    await request(app)
      .put("/settings/threshold")
      .set("Authorization", `Bearer ${token}`)
      .send({ expenseAlertThreshold: 10000 });

    // Below or equal threshold -> no alert
    const belowResult = await notificationService.processExpenseCreatedEvent({
      eventId: "evt-below",
      eventType: "expense.created",
      userId: "user-1",
      transactionId: "tx-1",
      amount: 10000,
      category: "Food & Dining",
      occurredAt: "2026-11-10T10:00:00.000Z",
    });
    expect(belowResult).toEqual({ alerted: false, duplicate: false });

    // Crosses threshold -> alert created
    const aboveEvent = {
      eventId: "evt-above",
      eventType: "expense.created" as const,
      userId: "user-1",
      transactionId: "tx-2",
      amount: 14500,
      category: "Shopping",
      occurredAt: "2026-11-11T10:00:00.000Z",
    };
    const aboveResult = await notificationService.processExpenseCreatedEvent(aboveEvent);
    expect(aboveResult).toEqual({ alerted: true, duplicate: false });

    // Duplicate delivery -> skipped idempotently
    const duplicateResult = await notificationService.processExpenseCreatedEvent(aboveEvent);
    expect(duplicateResult).toEqual({ alerted: false, duplicate: true });

    const listRes = await request(app)
      .get("/notifications")
      .set("Authorization", `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.unreadCount).toBe(1);
  });

  it("PATCH /notifications/:id/read enforces ownership and marks notification read", async () => {
    const { app, notificationService } = buildTestApp();
    const ownerToken = signUserToken("owner-user");
    const otherToken = signUserToken("other-user");

    await notificationService.processExpenseCreatedEvent({
      eventId: "evt-alert-1",
      eventType: "expense.created",
      userId: "owner-user",
      transactionId: "tx-99",
      amount: 25000,
      category: "Travel",
      occurredAt: "2026-11-12T10:00:00.000Z",
    });

    const listRes = await request(app)
      .get("/notifications")
      .set("Authorization", `Bearer ${ownerToken}`);
    const notificationId = listRes.body.data.items[0].id as string;

    const forbiddenRes = await request(app)
      .patch(`/notifications/${notificationId}/read`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(forbiddenRes.status).toBe(403);

    const readRes = await request(app)
      .patch(`/notifications/${notificationId}/read`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.notification.isRead).toBe(true);

    const unreadListRes = await request(app)
      .get("/notifications?unreadOnly=true")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(unreadListRes.body.data.items).toHaveLength(0);
    expect(unreadListRes.body.data.unreadCount).toBe(0);
  });

  it("GET /metrics exposes RabbitMQ and HTTP error metrics", async () => {
    const { app } = buildTestApp();
    await request(app).get("/notifications"); // triggers 401 -> http_errors_total

    const metricsRes = await request(app).get("/metrics");
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('fintrack_service_up{service="notification-service"} 1');
    expect(metricsRes.text).toContain('fintrack_dependency_up{service="notification-service",dependency="rabbitmq"} 1');
    expect(metricsRes.text).toContain('fintrack_http_errors_total{service="notification-service"');
  });
});
