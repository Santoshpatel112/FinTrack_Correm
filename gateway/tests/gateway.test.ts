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
});
