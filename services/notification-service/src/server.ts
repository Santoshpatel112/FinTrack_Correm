import http from "node:http";
import { createNotificationApp } from "./app";
import {
  connectNotificationDatabase,
  disconnectNotificationDatabase,
} from "./config/database";
import { loadNotificationEnv } from "./config/env";
import { logger } from "./config/logger";
import { RabbitMqExpenseConsumer } from "./messaging/rabbitmq.consumer";
import { SocketIoNotificationServer } from "./realtime/notification.socket";

async function startServer(): Promise<void> {
  const env = loadNotificationEnv();
  await connectNotificationDatabase(env.NOTIFICATION_MONGO_URI);

  let consumer: RabbitMqExpenseConsumer | null = null;

  const { app, notificationService } = createNotificationApp({
    env,
    checkRabbitMq: () => consumer?.isConnected() ?? false,
  });
  const httpServer = http.createServer(app);
  const socketServer = new SocketIoNotificationServer(httpServer, env);
  notificationService.setRealtimeEmitter(socketServer);

  consumer = new RabbitMqExpenseConsumer(env.RABBITMQ_URL, notificationService);
  await consumer.connectAndConsume();

  httpServer.listen(env.NOTIFICATION_SERVICE_PORT, () => {
    logger.info({ port: env.NOTIFICATION_SERVICE_PORT }, "Notification Service listening");
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down Notification Service");
    await socketServer.close();
    httpServer.close(async () => {
      await consumer.close();
      await disconnectNotificationDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((error) => {
  logger.fatal({ err: error }, "Failed to start Notification Service");
  process.exit(1);
});
