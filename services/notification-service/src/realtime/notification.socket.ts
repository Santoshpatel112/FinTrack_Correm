import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server as SocketIOServer, type Socket } from "socket.io";
import {
  NOTIFICATION_SOCKET_EVENTS,
  type AccessTokenClaims,
  type NotificationCreatedSocketPayload,
  type UnreadCountSocketPayload,
} from "@fintrack/shared-contracts";
import type { NotificationEnv } from "../config/env";
import { logger } from "../config/logger";

export interface INotificationRealtimeEmitter {
  emitNotificationCreated(userId: string, payload: NotificationCreatedSocketPayload): void;
  emitUnreadCount(userId: string, payload: UnreadCountSocketPayload): void;
  close(): Promise<void>;
}

export function getUserNotificationRoom(userId: string): string {
  return `user:${userId}`;
}

export class NoopNotificationRealtimeEmitter implements INotificationRealtimeEmitter {
  emitNotificationCreated(): void {}
  emitUnreadCount(): void {}
  async close(): Promise<void> {
    return Promise.resolve();
  }
}

function extractSocketToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim().length > 0) {
    return authToken.replace(/^Bearer\s+/i, "").trim();
  }

  const authHeader = socket.handshake.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  return null;
}

export class SocketIoNotificationServer implements INotificationRealtimeEmitter {
  public readonly io: SocketIOServer;

  constructor(httpServer: HttpServer, env: NotificationEnv) {
    const allowedOrigins = env.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);

    this.io = new SocketIOServer(httpServer, {
      path: "/socket.io",
      cors: {
        origin: (origin, callback) => {
          if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
            callback(null, true);
            return;
          }
          callback(new Error("Origin not allowed by Socket.IO CORS"));
        },
        credentials: true,
      },
    });

    this.io.use((socket, next) => {
      const token = extractSocketToken(socket);
      if (!token) {
        next(new Error("Authentication required"));
        return;
      }

      try {
        const claims = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenClaims;
        if (claims.tokenType !== "access" || !claims.sub) {
          next(new Error("Invalid access token"));
          return;
        }
        socket.data.authenticatedUserId = claims.sub;
        next();
      } catch {
        next(new Error("Invalid or expired access token"));
      }
    });

    this.io.on("connection", (socket) => {
      const userId = socket.data.authenticatedUserId as string | undefined;
      if (!userId) {
        socket.disconnect(true);
        return;
      }

      const roomName = getUserNotificationRoom(userId);
      void socket.join(roomName);
      logger.info({ socketId: socket.id, userId, roomName }, "Notification socket connected");

      socket.on("disconnect", (reason) => {
        logger.info({ socketId: socket.id, userId, reason }, "Notification socket disconnected");
      });
    });
  }

  emitNotificationCreated(userId: string, payload: NotificationCreatedSocketPayload): void {
    this.io.to(getUserNotificationRoom(userId)).emit(NOTIFICATION_SOCKET_EVENTS.CREATED, payload);
  }

  emitUnreadCount(userId: string, payload: UnreadCountSocketPayload): void {
    this.io.to(getUserNotificationRoom(userId)).emit(NOTIFICATION_SOCKET_EVENTS.UNREAD_COUNT, payload);
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.io.close(() => resolve());
    });
  }
}
