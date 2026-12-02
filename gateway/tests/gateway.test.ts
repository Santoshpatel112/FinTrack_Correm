import http, { type IncomingMessage, type ServerResponse } from "node:http";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createGatewayApp } from "../src/app";
import { loadGatewayEnv } from "../src/config/env";

interface CapturedRequest {
  url?: string;
  method?: string;
  headers: http.IncomingHttpHeaders;
}

function startMockService(): Promise<{
  server: http.Server;
  url: string;
  captured: CapturedRequest[];
}> {
  return new Promise((resolve) => {
    const captured: CapturedRequest[] = [];
    const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
      captured.push({
        url: req.url,
        method: req.method,
        headers: req.headers,
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, path: req.url }));
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${port}`, captured });
    });
  });
}

describe("API Gateway", () => {
  it("GET /health returns gateway status", async () => {
    const env = loadGatewayEnv({ NODE_ENV: "test" });
    const app = createGatewayApp(env);

    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      service: "api-gateway",
      status: "ok",
    });
    expect(res.headers["x-request-id"]).toBeDefined();
  });

  it("rejects unauthenticated requests to protected routes", async () => {
    const env = loadGatewayEnv({ NODE_ENV: "test" });
    const app = createGatewayApp(env);

    const res = await request(app).get("/api/transactions");
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toEqual([]);
  });

  it("verifies JWT, strips spoofed identity headers, and proxies to downstream service", async () => {
    const mockTxService = await startMockService();
    try {
      const env = loadGatewayEnv({
        NODE_ENV: "test",
        TRANSACTION_SERVICE_URL: mockTxService.url,
        INTERNAL_SERVICE_TOKEN: "gateway-internal-secret",
      });
      const app = createGatewayApp(env);

      const accessToken = jwt.sign(
        { sub: "user-123", email: "user@fintrack.in", tokenType: "access" },
        env.JWT_ACCESS_SECRET,
        { expiresIn: "15m" }
      );

      const res = await request(app)
        .get("/api/transactions?month=2026-11")
        .set("Authorization", `Bearer ${accessToken}`)
        .set("x-user-id", "spoofed-attacker-id");

      expect(res.status).toBe(200);
      expect(res.body.path).toBe("/transactions?month=2026-11");
      expect(mockTxService.captured).toHaveLength(1);
      expect(mockTxService.captured[0]?.headers["x-user-id"]).toBe("user-123");
      expect(mockTxService.captured[0]?.headers["x-user-email"]).toBe("user@fintrack.in");
      expect(mockTxService.captured[0]?.headers["x-internal-token"]).toBe(
        "gateway-internal-secret"
      );
      expect(mockTxService.captured[0]?.headers["x-request-id"]).toBeDefined();
    } finally {
      await new Promise<void>((resolve) => mockTxService.server.close(() => resolve()));
    }
  });

  it("allows public auth login route without JWT", async () => {
    const mockAuthService = await startMockService();
    try {
      const env = loadGatewayEnv({
        NODE_ENV: "test",
        AUTH_SERVICE_URL: mockAuthService.url,
      });
      const app = createGatewayApp(env);

      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "demo@fintrack.in", password: "DemoUser@123" });

      expect(res.status).toBe(200);
      expect(mockAuthService.captured[0]?.url).toBe("/login");
    } finally {
      await new Promise<void>((resolve) => mockAuthService.server.close(() => resolve()));
    }
  });

  it("returns 502 with consistent JSON error when downstream service is unreachable", async () => {
    const env = loadGatewayEnv({
      NODE_ENV: "test",
      AUTH_SERVICE_URL: "http://127.0.0.1:59999",
    });
    const app = createGatewayApp(env);

    const res = await request(app).post("/api/auth/login").send({});
    expect(res.status).toBe(502);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain("auth-service");
  });

  it("blocks ordinary USER from GET /api/admin/overview even when spoofing x-user-role header", async () => {
    const env = loadGatewayEnv({ NODE_ENV: "test" });
    const app = createGatewayApp(env);

    const userToken = jwt.sign(
      { sub: "user-123", email: "user@fintrack.in", name: "Standard User", role: "USER", tokenType: "access" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" }
    );

    const res = await request(app)
      .get("/api/admin/overview")
      .set("Authorization", `Bearer ${userToken}`)
      .set("x-user-role", "ADMIN");

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("aggregates overview stats across services when caller holds ADMIN role", async () => {
    const startJsonMock = (payload: unknown): Promise<{ server: http.Server; url: string; captured: CapturedRequest[] }> =>
      new Promise((resolve) => {
        const captured: CapturedRequest[] = [];
        const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
          captured.push({ url: req.url, method: req.method, headers: req.headers });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true, data: payload }));
        });
        server.listen(0, "127.0.0.1", () => {
          const address = server.address();
          const port = typeof address === "object" && address ? address.port : 0;
          resolve({ server, url: `http://127.0.0.1:${port}`, captured });
        });
      });

    const mockAuth = await startJsonMock({
      totalUsers: 2,
      users: [
        {
          id: "admin-1",
          name: "Platform Admin",
          email: "admin@fintrack.in",
          role: "ADMIN",
          createdAt: "2026-04-01T00:00:00.000Z",
        },
      ],
    });
    const mockTx = await startJsonMock({
      totalTransactions: 5,
      totalIncomeVolume: 85000,
      totalExpenseVolume: 12000,
      netPlatformVolume: 73000,
      recentTransactions: [],
    });
    const mockNotif = await startJsonMock({
      totalAlerts: 1,
      unreadAlerts: 1,
      recentAlerts: [],
    });

    try {
      const env = loadGatewayEnv({
        NODE_ENV: "test",
        AUTH_SERVICE_URL: mockAuth.url,
        TRANSACTION_SERVICE_URL: mockTx.url,
        NOTIFICATION_SERVICE_URL: mockNotif.url,
      });
      const app = createGatewayApp(env);

      const adminToken = jwt.sign(
        { sub: "admin-1", email: "admin@fintrack.in", name: "Platform Admin", role: "ADMIN", tokenType: "access" },
        env.JWT_ACCESS_SECRET,
        { expiresIn: "15m" }
      );

      const res = await request(app)
        .get("/api/admin/overview")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.totalUsers).toBe(2);
      expect(res.body.data.transactionStats.totalIncomeVolume).toBe(85000);
      expect(res.body.data.notificationStats.unreadAlerts).toBe(1);
      expect(mockAuth.captured[0]?.url).toBe("/admin/users");
      expect(mockAuth.captured[0]?.headers["x-user-role"]).toBe("ADMIN");
      expect(mockTx.captured[0]?.url).toBe("/transactions/admin/stats");
      expect(mockNotif.captured[0]?.url).toBe("/notifications/admin/stats");
    } finally {
      await Promise.all([
        new Promise<void>((resolve) => mockAuth.server.close(() => resolve())),
        new Promise<void>((resolve) => mockTx.server.close(() => resolve())),
        new Promise<void>((resolve) => mockNotif.server.close(() => resolve())),
      ]);
    }
  });

  it("GET /metrics exposes Prometheus metrics for HTTP traffic and latency", async () => {
    const env = loadGatewayEnv({ NODE_ENV: "test" });
    const app = createGatewayApp(env);

    await request(app).get("/health");
    const metricsRes = await request(app).get("/metrics");
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('fintrack_service_up{service="api-gateway"} 1');
    expect(metricsRes.text).toContain('fintrack_http_requests_total{service="api-gateway"');
    expect(metricsRes.text).toContain("fintrack_http_request_duration_seconds");
  });

  it("retries transient upstream errors and returns 503 when circuit opens on sustained outage", async () => {
    const startFlakyServer = (failCountBeforeRecovery: number) =>
      new Promise<{ server: http.Server; url: string }>((resolve) => {
        let count = 0;
        const server = http.createServer((_req, res) => {
          count += 1;
          if (count <= failCountBeforeRecovery) {
            res.writeHead(503, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              success: true,
              data: {
                totalUsers: 1,
                users: [],
                totalTransactions: 0,
                totalIncomeVolume: 0,
                totalExpenseVolume: 0,
                netPlatformVolume: 0,
                recentTransactions: [],
                totalAlerts: 0,
                unreadAlerts: 0,
                recentAlerts: [],
              },
            })
          );
        });
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address();
          const port = typeof addr === "object" && addr ? addr.port : 0;
          resolve({ server, url: `http://127.0.0.1:${port}` });
        });
      });

    // Fail 2 attempts on auth mock then recover on attempt 3 via bounded retries
    const flakyAuth = await startFlakyServer(2);
    const downTx = await startFlakyServer(999);
    const healthyNotif = await startFlakyServer(0);

    try {
      const env = loadGatewayEnv({
        NODE_ENV: "test",
        AUTH_SERVICE_URL: flakyAuth.url,
        TRANSACTION_SERVICE_URL: downTx.url,
        NOTIFICATION_SERVICE_URL: healthyNotif.url,
      });
      const app = createGatewayApp(env);

      const adminToken = jwt.sign(
        { sub: "admin-1", email: "admin@fintrack.in", name: "Platform Admin", role: "ADMIN", tokenType: "access" },
        env.JWT_ACCESS_SECRET,
        { expiresIn: "15m" }
      );

      // First 5 failing calls return 502; 6th call fast-fails with 503 due to OPEN circuit breaker
      for (let i = 0; i < 5; i += 1) {
        const res = await request(app)
          .get("/api/admin/overview")
          .set("Authorization", `Bearer ${adminToken}`);
        expect(res.status).toBe(502);
      }

      const openCircuitRes = await request(app)
        .get("/api/admin/overview")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(openCircuitRes.status).toBe(503);
      expect(openCircuitRes.body.message).toContain("circuit breaker open");

      const healthRes = await request(app).get("/health");
      expect(healthRes.body.status).toBe("degraded");
      expect(healthRes.body.dependencies.transactionService).toBe("disconnected");
    } finally {
      await Promise.all([
        new Promise<void>((resolve) => flakyAuth.server.close(() => resolve())),
        new Promise<void>((resolve) => downTx.server.close(() => resolve())),
        new Promise<void>((resolve) => healthyNotif.server.close(() => resolve())),
      ]);
    }
  });
});
