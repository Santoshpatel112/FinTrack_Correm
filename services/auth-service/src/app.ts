import express, { type Express } from "express";
import type { HealthCheckResponse } from "@fintrack/shared-contracts";
import { isDatabaseConnected } from "./config/database";
import type { AuthEnv } from "./config/env";
import { AuthController } from "./controllers/auth.controller";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContextMiddleware } from "./middleware/request-context";
import { createAuthMetrics } from "./observability/metrics";
import { type IAuthRepository, MongooseAuthRepository } from "./repositories/auth.repository";
import { createAuthRouter } from "./routes/auth.routes";
import { AuthService } from "./services/auth.service";

export interface AuthAppOptions {
  env: AuthEnv;
  repository?: IAuthRepository;
  checkDatabase?: () => boolean;
}

export interface AuthAppBundle {
  app: Express;
  authService: AuthService;
}

export function createAuthAppWithService(options: AuthAppOptions): AuthAppBundle {
  const app = express();
  const repository = options.repository ?? new MongooseAuthRepository();
  const authService = new AuthService(repository, options.env);
  const authController = new AuthController(authService);
  const checkDatabase = options.checkDatabase ?? isDatabaseConnected;
  const metrics = createAuthMetrics(checkDatabase, options.env.NODE_ENV === "test");

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(requestContextMiddleware);
  app.use(metrics.middleware);

  app.get("/health", (_req, res) => {
    const dbConnected = options.env.NODE_ENV === "test" ? true : checkDatabase();
    const payload: HealthCheckResponse = {
      success: true,
      service: "auth-service",
      status: dbConnected ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb: dbConnected ? "connected" : "disconnected",
      },
    };
    res.status(dbConnected ? 200 : 503).json(payload);
  });

  app.get("/metrics", (req, res, next) => {
    void metrics.handler(req, res).catch(next);
  });

  app.use("/", createAuthRouter(authController, options.env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, authService };
}

export function createAuthApp(options: AuthAppOptions): Express {
  return createAuthAppWithService(options).app;
}
