import express, { type Express } from "express";
import type { HealthCheckResponse } from "@fintrack/shared-contracts";
import { type ISummaryCache, NoopSummaryCache } from "./cache/summary.cache";
import { isDatabaseConnected } from "./config/database";
import type { TransactionEnv } from "./config/env";
import { TransactionController } from "./controllers/transaction.controller";
import type { IEventPublisher } from "./messaging/rabbitmq.publisher";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContextMiddleware } from "./middleware/request-context";
import { createTransactionMetrics } from "./observability/metrics";
import {
  type ITransactionRepository,
  MongooseTransactionRepository,
} from "./repositories/transaction.repository";
import { createTransactionRouter } from "./routes/transaction.routes";
import { TransactionService } from "./services/transaction.service";

export interface TransactionAppOptions {
  env: TransactionEnv;
  repository?: ITransactionRepository;
  eventPublisher: IEventPublisher;
  summaryCache?: ISummaryCache;
  checkDatabase?: () => boolean;
}

export function createTransactionApp(options: TransactionAppOptions): Express {
  const app = express();
  const repository = options.repository ?? new MongooseTransactionRepository();
  const summaryCache = options.summaryCache ?? new NoopSummaryCache();
  const transactionService = new TransactionService(
    repository,
    options.eventPublisher,
    summaryCache
  );
  const controller = new TransactionController(transactionService);
  const checkDatabase = options.checkDatabase ?? isDatabaseConnected;
  const metrics = createTransactionMetrics({
    checkDatabase,
    checkRabbitMq: () => options.eventPublisher.isConnected(),
    checkRedis: () => summaryCache.isConnected(),
    isTestEnv: options.env.NODE_ENV === "test",
  });

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(requestContextMiddleware);
  app.use(metrics.middleware);

  app.get("/health", (_req, res) => {
    const dbConnected = options.env.NODE_ENV === "test" ? true : checkDatabase();
    const brokerConnected =
      options.env.NODE_ENV === "test" ? true : options.eventPublisher.isConnected();
    const redisConnected =
      options.env.NODE_ENV === "test" ? true : summaryCache.isConnected();

    const payload: HealthCheckResponse = {
      success: true,
      service: "transaction-service",
      status: dbConnected ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb: dbConnected ? "connected" : "disconnected",
        rabbitmq: brokerConnected ? "connected" : "disconnected",
        redis: redisConnected ? "connected" : "disconnected",
      },
    };
    res.status(dbConnected ? 200 : 503).json(payload);
  });

  app.get("/metrics", (req, res, next) => {
    void metrics.handler(req, res).catch(next);
  });

  app.use("/transactions", createTransactionRouter(controller, options.env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
