"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  NOTIFICATION_SOCKET_EVENTS,
  type NotificationCreatedSocketPayload,
  type NotificationRecord,
  type UnreadCountSocketPayload,
} from "@fintrack/shared-contracts";
import { getStoredAccessToken } from "@/lib/api-client";

const GATEWAY_URL = (
  process.env.NEXT_PUBLIC_API_GATEWAY_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

interface UseNotificationSocketOptions {
  enabled: boolean;
  onNotificationCreated: (notification: NotificationRecord, unreadCount: number) => void;
  onUnreadCountChanged: (unreadCount: number) => void;
}

export function useNotificationSocket({
  enabled,
  onNotificationCreated,
  onUnreadCountChanged,
}: UseNotificationSocketOptions) {
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const createdHandlerRef = useRef(onNotificationCreated);
  const unreadHandlerRef = useRef(onUnreadCountChanged);

  useEffect(() => {
    createdHandlerRef.current = onNotificationCreated;
    unreadHandlerRef.current = onUnreadCountChanged;
  }, [onNotificationCreated, onUnreadCountChanged]);

  useEffect(() => {
    if (!enabled) {
      setIsRealtimeConnected(false);
      return;
    }

    const socket: Socket = io(GATEWAY_URL, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      auth: (callback) => {
        callback({ token: getStoredAccessToken() ?? "" });
      },
    });

    socket.on("connect", () => {
      setIsRealtimeConnected(true);
    });

    socket.on("disconnect", () => {
      setIsRealtimeConnected(false);
    });

    socket.on("connect_error", () => {
      setIsRealtimeConnected(false);
    });

    socket.on(
      NOTIFICATION_SOCKET_EVENTS.CREATED,
      (payload: NotificationCreatedSocketPayload) => {
        createdHandlerRef.current(payload.notification, payload.unreadCount);
      }
    );

    socket.on(
      NOTIFICATION_SOCKET_EVENTS.UNREAD_COUNT,
      (payload: UnreadCountSocketPayload) => {
        unreadHandlerRef.current(payload.unreadCount);
      }
    );

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      setIsRealtimeConnected(false);
    };
  }, [enabled]);

  return { isRealtimeConnected };
}
