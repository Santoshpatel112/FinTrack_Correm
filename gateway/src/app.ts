import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import type { ApiErrorResponse, HealthCheckResponse } from "@fintrack/shared-contracts";
import type { GatewayEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { createJwtAuthMiddleware } from "./middleware/jwt-auth";
import { requestIdMiddleware, type GatewayRequest } from "./middleware/request-id";
import { requireAdminMiddleware } from "./middleware/require-admin";
import { createGatewayMetrics } from "./observability/metrics";
import { createAdminRouter, createDownstreamBreakers } from "./routes/admin.routes";
import { createServiceProxies } from "./routes/proxy.routes";

function loadOpenApiSpec(): Record<string, unknown> {
  const candidatePaths = [
    path.resolve(process.cwd(), "docs/openapi.yaml"),
    path.resolve(process.cwd(), "../docs/openapi.yaml"),
    path.resolve(__dirname, "../../../docs/openapi.yaml"),
  ];

  for (const specPath of candidatePaths) {
    if (existsSync(specPath)) {
      const content = readFileSync(specPath, "utf-8");
      return YAML.parse(content) as Record<string, unknown>;
    }
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "FinTrack API Gateway",
      version: "1.0.0",
      description: "OpenAPI specification for FinTrack microservices",
    },
    paths: {},
  };
}

export interface GatewayAppBundle {
  app: Express;
  proxies: ReturnType<typeof createServiceProxies>;
}

export function createGatewayAppWithProxies(env: GatewayEnv): GatewayAppBundle {
  const app = express();
  const requireAuth = createJwtAuthMiddleware(env);
  const proxies = createServiceProxies(env);
  const breakers = createDownstreamBreakers();
  const openApiSpec = loadOpenApiSpec();

  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "x-request-id"],
      exposedHeaders: ["x-request-id"],
    })
  );

  app.use(requestIdMiddleware);

  const metrics = createGatewayMetrics(env.NODE_ENV === "test");
  app.use(metrics.middleware);

  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.path === "/health" || req.path === "/metrics",
      handler: (req, res) => {
        const gatewayReq = req as GatewayRequest;
        const payload: ApiErrorResponse = {
          success: false,
          message: "Too many requests, please try again later",
          errors: [],
          requestId: gatewayReq.requestId,
        };
        res.status(429).json(payload);
      },
    })
  );

  app.get("/health", (_req, res) => {
    const anyBreakerOpen =
      breakers.auth.getState() === "OPEN" ||
      breakers.transaction.getState() === "OPEN" ||
      breakers.notification.getState() === "OPEN";

    const payload: HealthCheckResponse = {
      success: true,
      service: "api-gateway",
      status: anyBreakerOpen ? "degraded" : "ok",
      timestamp: new Date().toISOString(),
      dependencies: {
        authService: breakers.auth.getState() === "OPEN" ? "disconnected" : "connected",
        transactionService:
          breakers.transaction.getState() === "OPEN" ? "disconnected" : "connected",
        notificationService:
          breakers.notification.getState() === "OPEN" ? "disconnected" : "connected",
      },
    };
    res.status(200).json(payload);
  });

  app.get("/metrics", (req, res, next) => {
    void metrics.handler(req, res).catch(next);
  });

  app.get("/api/docs.json", (_req, res) => {
    res.status(200).json(openApiSpec);
  });

  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Public auth endpoints do not require an access token
  app.use("/api/auth/register", proxies.authProxy);
  app.use("/api/auth/login", proxies.authProxy);
  app.use("/api/auth/refresh", proxies.authProxy);
  app.use("/api/auth/logout", proxies.authProxy);

  // Protected auth endpoints (e.g., GET /api/auth/me)
  app.use("/api/auth", requireAuth, proxies.authProxy);

  // Protected domain microservice routes
  app.use("/api/admin", requireAuth, requireAdminMiddleware, createAdminRouter(env, breakers));
  app.use("/api/transactions", requireAuth, proxies.transactionProxy);
  app.use("/api/notifications", requireAuth, proxies.notificationProxy);
  app.use("/api/settings", requireAuth, proxies.settingsProxy);

  // Socket.IO endpoint (JWT verified by notification-service during socket handshake)
  app.use("/socket.io", proxies.socketIoProxy);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, proxies };
}

export function createGatewayApp(env: GatewayEnv): Express {
  return createGatewayAppWithProxies(env).app;
}
