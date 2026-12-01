import express, { type Express } from "express";
import type { HealthCheckResponse } from "@fintrack/shared-contracts";
import { isDatabaseConnected } from "./config/database";
import type { NotificationEnv } from "./config/env";
import { NotificationController } from "./controllers/notification.controller";
import type { IEventConsumer } from "./messaging/rabbitmq.consumer";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContextMiddleware } from "./middleware/request-context";
import {
  type INotificationRepository,
  MongooseNotificationRepository,
} from "./repositories/notification.repository";
import { createNotificationRouter } from "./routes/notification.routes";
import { NotificationService } from "./services/notification.service";

export interface NotificationAppOptions {
  env: NotificationEnv;
  repository?: INotificationRepository;
  eventConsumer?: IEventConsumer;
  checkDatabase?: () => boolean;
}

export function createNotificationApp(options: NotificationAppOptions): {
  app: Express;
  notificationService: NotificationService;
} {
  const app = express();
  const repository = options.repository ?? new MongooseNotificationRepository();
  const notificationService = new NotificationService(repository, options.env);
  const controller = new NotificationController(notificationService);
  const checkDatabase = options.checkDatabase ?? isDatabaseConnected;

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(requestContextMiddleware);

  app.get("/health", (_req, res) => {
    const dbConnected = options.env.NODE_ENV === "test" ? true : checkDatabase();
    const brokerConnected =
      options.env.NODE_ENV === "test" ? true : (options.eventConsumer?.isConnected() ?? false);

    const payload: HealthCheckResponse = {
      success: true,
      service: "notification-service",
      status: dbConnected ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb: dbConnected ? "connected" : "disconnected",
        rabbitmq: brokerConnected ? "connected" : "disconnected",
      },
    };
    res.status(dbConnected ? 200 : 503).json(payload);
  });

  app.use("/", createNotificationRouter(controller, options.env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, notificationService };
}
