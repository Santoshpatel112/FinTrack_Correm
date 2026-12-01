import http from "node:http";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { io as createClientSocket, type Socket as ClientSocket } from "socket.io-client";
import {
  NOTIFICATION_SOCKET_EVENTS,
  type AdminNotificationStats,
  type NotificationCreatedSocketPayload,
  type NotificationQuery,
  type NotificationRecord,
  type NotificationsListResponse,
  type ThresholdSettings,
  type UnreadCountSocketPayload,
} from "@fintrack/shared-contracts";
import { loadNotificationEnv } from "../src/config/env";
import { SocketIoNotificationServer } from "../src/realtime/notification.socket";
import type {
  CreateNotificationInput,
  INotificationRepository,
} from "../src/repositories/notification.repository";
import { NotificationService } from "../src/services/notification.service";

class SocketTestNotificationRepository implements INotificationRepository {
  private readonly processed = new Set<string>();
  private readonly items = new Map<string, NotificationRecord>();
  private readonly thresholds = new Map<string, ThresholdSettings>();

  async hasProcessedEvent(eventId: string): Promise<boolean> {
    return this.processed.has(eventId);
  }

  async markEventProcessed(eventId: string): Promise<void> {
    this.processed.add(eventId);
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
    this.items.set(record.id, record);
    return record;
  }

  async listNotifications(
    userId: string,
    _query: NotificationQuery
  ): Promise<NotificationsListResponse> {
    const userItems = Array.from(this.items.values()).filter((n) => n.userId === userId);
    return {
      items: userItems,
      unreadCount: userItems.filter((n) => !n.isRead).length,
      pagination: { page: 1, limit: 20, totalItems: userItems.length, totalPages: 1 },
    };
  }

  async countUnread(userId: string): Promise<number> {
    return Array.from(this.items.values()).filter((n) => n.userId === userId && !n.isRead).length;
  }

  async findNotificationById(notificationId: string): Promise<NotificationRecord | null> {
    return this.items.get(notificationId) ?? null;
  }

  async markAsRead(notificationId: string): Promise<NotificationRecord | null> {
    const existing = this.items.get(notificationId);
    if (!existing) return null;
    const updated: NotificationRecord = {
      ...existing,
      isRead: true,
      readAt: new Date().toISOString(),
    };
    this.items.set(notificationId, updated);
    return updated;
  }

  async getThreshold(userId: string): Promise<ThresholdSettings | null> {
    return this.thresholds.get(userId) ?? null;
  }

  async upsertThreshold(
    userId: string,
    expenseAlertThreshold: number
  ): Promise<ThresholdSettings> {
    const record: ThresholdSettings = {
      userId,
      expenseAlertThreshold,
      updatedAt: new Date().toISOString(),
    };
    this.thresholds.set(userId, record);
    return record;
  }

  async getAdminStats(): Promise<AdminNotificationStats> {
    return { totalAlerts: 0, unreadAlerts: 0, recentAlerts: [] };
  }
}

describe("Socket.IO Real-Time Notifications", () => {
  const env = loadNotificationEnv({ NODE_ENV: "test", DEFAULT_EXPENSE_THRESHOLD: "10000" });

  function signAccessToken(userId: string) {
    return jwt.sign(
      { sub: userId, email: `${userId}@fintrack.in`, tokenType: "access" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" }
    );
  }

  async function startSocketStack() {
    const httpServer = http.createServer();
    const socketServer = new SocketIoNotificationServer(httpServer, env);
    const repository = new SocketTestNotificationRepository();
    const service = new NotificationService(repository, env, socketServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });

    const address = httpServer.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const url = `http://127.0.0.1:${port}`;

    return {
      url,
      service,
      close: async () => {
        await socketServer.close();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      },
    };
  }

  function connectClient(url: string, token?: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const socket = createClientSocket(url, {
        path: "/socket.io",
        transports: ["websocket"],
        reconnection: false,
        auth: token ? { token } : {},
      });
      socket.once("connect", () => resolve(socket));
      socket.once("connect_error", (err) => {
        socket.disconnect();
        reject(err);
      });
    });
  }

  it("rejects unauthenticated and invalid-token socket connections", async () => {
    const stack = await startSocketStack();
    try {
      await expect(connectClient(stack.url)).rejects.toThrow(/Authentication required/);
      await expect(connectClient(stack.url, "invalid.jwt.token")).rejects.toThrow(
        /Invalid or expired access token/
      );
    } finally {
      await stack.close();
    }
  });

  it("delivers persisted alerts only to the authenticated owner room and emits unread count updates", async () => {
    const stack = await startSocketStack();
    const userASocket = await connectClient(stack.url, signAccessToken("user-a"));
    const userBSocket = await connectClient(stack.url, signAccessToken("user-b"));

    try {
      const receivedByA: NotificationCreatedSocketPayload[] = [];
      const receivedByB: NotificationCreatedSocketPayload[] = [];
      const unreadUpdatesA: UnreadCountSocketPayload[] = [];

      const waitForAlertA = new Promise<void>((resolve) => {
        userASocket.on(NOTIFICATION_SOCKET_EVENTS.CREATED, (payload) => {
          receivedByA.push(payload);
          resolve();
        });
      });

      userBSocket.on(NOTIFICATION_SOCKET_EVENTS.CREATED, (payload) => {
        receivedByB.push(payload);
      });

      const waitForUnreadA = new Promise<void>((resolve) => {
        userASocket.on(NOTIFICATION_SOCKET_EVENTS.UNREAD_COUNT, (payload) => {
          unreadUpdatesA.push(payload);
          resolve();
        });
      });

      await stack.service.processExpenseCreatedEvent({
        eventId: "evt-socket-1",
        eventType: "expense.created",
        userId: "user-a",
        transactionId: "tx-socket-1",
        amount: 15500,
        category: "Travel",
        occurredAt: "2026-12-01T12:00:00.000Z",
      });

      await waitForAlertA;
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(receivedByA).toHaveLength(1);
      expect(receivedByA[0]?.notification.amount).toBe(15500);
      expect(receivedByA[0]?.unreadCount).toBe(1);
      expect(receivedByB).toHaveLength(0);

      const notifId = receivedByA[0]?.notification.id;
      expect(notifId).toBeDefined();
      await stack.service.markNotificationRead("user-a", notifId!);
      await waitForUnreadA;

      expect(unreadUpdatesA).toEqual([{ unreadCount: 0 }]);
    } finally {
      userASocket.disconnect();
      userBSocket.disconnect();
      await stack.close();
    }
  });
});
