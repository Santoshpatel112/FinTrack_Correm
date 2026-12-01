import type { NextFunction, Request, Response } from "express";
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "prom-client";

const SERVICE_NAME = "api-gateway";

function normalizeRoute(req: Request): string {
  const routePath =
    typeof req.route?.path === "string" ? `${req.baseUrl}${req.route.path}` : req.path;
  return routePath
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, "/:id")
    .replace(/\/[0-9a-f-]{36}(?=\/|$)/gi, "/:id");
}

export interface GatewayMetrics {
  registry: Registry;
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  handler: (_req: Request, res: Response) => Promise<void>;
}

export function createGatewayMetrics(isTestEnv: boolean): GatewayMetrics {
  const registry = new Registry();
  if (!isTestEnv) {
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
  serviceUpGauge.set({ service: SERVICE_NAME }, 1);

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
    serviceUpGauge.set({ service: SERVICE_NAME }, 1);
    res.setHeader("Content-Type", registry.contentType);
    res.status(200).send(await registry.metrics());
  };

  return { registry, middleware, handler };
}
