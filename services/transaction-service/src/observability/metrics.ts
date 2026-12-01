import type { NextFunction, Request, Response } from "express";
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "prom-client";

const SERVICE_NAME = "transaction-service";

function normalizeRoute(req: Request): string {
  const routePath =
    typeof req.route?.path === "string" ? `${req.baseUrl}${req.route.path}` : req.path;
  return routePath.replace(/\/[0-9a-f]{24}(?=\/|$)/gi, "/:id");
}

export interface TransactionDependencyChecks {
  checkDatabase: () => boolean;
  checkRabbitMq: () => boolean;
  checkRedis: () => boolean;
  isTestEnv: boolean;
}

export interface TransactionMetrics {
  registry: Registry;
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  handler: (_req: Request, res: Response) => Promise<void>;
}

export function createTransactionMetrics(
  checks: TransactionDependencyChecks
): TransactionMetrics {
  const registry = new Registry();
  if (!checks.isTestEnv) {
    collectDefaultMetrics({ register: registry, prefix: "fintrack_nodejs_" });
  }

  const httpRequestsTotal = new Counter({
    name: "fintrack_http_requests_total",
    help: "Total HTTP requests processed",
    labelNames: ["service", "method", "route", "status_code"],
    registers: [registry],
  });

  const httpErrorsTotal = new Counter({
    name: "fintrack_http_errors_total",
    help: "Total HTTP 4xx and 5xx error responses",
    labelNames: ["service", "method", "route", "status_code"],
    registers: [registry],
  });

  const httpDuration = new Histogram({
    name: "fintrack_http_request_duration_seconds",
    help: "HTTP request latency in seconds",
    labelNames: ["service", "method", "route", "status_code"],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  const serviceUpGauge = new Gauge({
    name: "fintrack_service_up",
    help: "Service readiness status (1 = up, 0 = degraded)",
    labelNames: ["service"],
    registers: [registry],
  });

  const dependencyUpGauge = new Gauge({
    name: "fintrack_dependency_up",
    help: "Dependency connectivity status (1 = connected, 0 = disconnected)",
    labelNames: ["service", "dependency"],
    registers: [registry],
  });

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (req.path === "/metrics") {
      next();
      return;
    }

    const startTimeNs = process.hrtime.bigint();
    res.on("finish", () => {
      const durationSeconds = Number(process.hrtime.bigint() - startTimeNs) / 1_000_000_000;
      const labels = {
        service: SERVICE_NAME,
        method: req.method,
        route: normalizeRoute(req),
        status_code: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      httpDuration.observe(labels, durationSeconds);
      if (res.statusCode >= 400) {
        httpErrorsTotal.inc(labels);
      }
    });
    next();
  };

  const handler = async (_req: Request, res: Response): Promise<void> => {
    const dbUp = checks.isTestEnv ? true : checks.checkDatabase();
    const rabbitUp = checks.isTestEnv ? true : checks.checkRabbitMq();
    const redisUp = checks.isTestEnv ? true : checks.checkRedis();

    serviceUpGauge.set({ service: SERVICE_NAME }, dbUp ? 1 : 0);
    dependencyUpGauge.set({ service: SERVICE_NAME, dependency: "mongodb" }, dbUp ? 1 : 0);
    dependencyUpGauge.set({ service: SERVICE_NAME, dependency: "rabbitmq" }, rabbitUp ? 1 : 0);
    dependencyUpGauge.set({ service: SERVICE_NAME, dependency: "redis" }, redisUp ? 1 : 0);

    res.setHeader("Content-Type", registry.contentType);
    res.status(200).send(await registry.metrics());
  };

  return { registry, middleware, handler };
}
