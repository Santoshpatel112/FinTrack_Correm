import http, { type IncomingMessage, type ServerResponse } from "node:http";
import {
  CircuitOpenError,
  ServiceCircuitBreaker,
  UpstreamHttpError,
  fetchJsonWithResilience,
} from "../src/utils/resilient-http";

function startSequenceServer(
  handler: (attempt: number, req: IncomingMessage, res: ServerResponse) => void
): Promise<{ server: http.Server; url: string; getCalls: () => number }> {
  return new Promise((resolve) => {
    let calls = 0;
    const server = http.createServer((req, res) => {
      calls += 1;
      handler(calls, req, res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        getCalls: () => calls,
      });
    });
  });
}

describe("Resilient inter-service HTTP client and circuit breaker", () => {
  it("retries transient 503 responses with exponential backoff + jitter and succeeds", async () => {
    const mock = await startSequenceServer((attempt, _req, res) => {
      if (attempt < 3) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, data: { ok: true, attempts: attempt } }));
    });

    const delays: number[] = [];
    try {
      const data = await fetchJsonWithResilience<{ ok: boolean; attempts: number }>(mock.url, {
        serviceName: "transaction-service",
        method: "GET",
        maxRetries: 2,
        baseDelayMs: 50,
        random: () => 0.5,
        sleep: async (ms) => {
          delays.push(ms);
        },
      });

      expect(data).toEqual({ ok: true, attempts: 3 });
      expect(mock.getCalls()).toBe(3);
      // 50 * 2^0 * 0.75 = 38, 50 * 2^1 * 0.75 = 75
      expect(delays).toEqual([38, 75]);
    } finally {
      await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    }
  });

  it("does not retry client 403 errors or trip the circuit breaker", async () => {
    const mock = await startSequenceServer((_attempt, _req, res) => {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false }));
    });

    const breaker = new ServiceCircuitBreaker({
      serviceName: "auth-service",
      failureThreshold: 2,
    });

    try {
      await expect(
        fetchJsonWithResilience(mock.url, {
          serviceName: "auth-service",
          method: "GET",
          maxRetries: 2,
          circuitBreaker: breaker,
          sleep: async () => undefined,
        })
      ).rejects.toBeInstanceOf(UpstreamHttpError);

      expect(mock.getCalls()).toBe(1);
      expect(breaker.getState()).toBe("CLOSED");
    } finally {
      await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    }
  });

  it("does not automatically retry non-idempotent POST requests", async () => {
    const mock = await startSequenceServer((_attempt, _req, res) => {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false }));
    });

    try {
      await expect(
        fetchJsonWithResilience(mock.url, {
          serviceName: "transaction-service",
          method: "POST",
          body: JSON.stringify({ amount: 100 }),
          maxRetries: 3,
          sleep: async () => undefined,
        })
      ).rejects.toBeInstanceOf(UpstreamHttpError);

      expect(mock.getCalls()).toBe(1);
    } finally {
      await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    }
  });

  it("opens after repeated failures, short-circuits requests, and closes on recovery probe", async () => {
    let shouldFail = true;
    const mock = await startSequenceServer((_attempt, _req, res) => {
      if (shouldFail) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, data: { recovered: true } }));
    });

    let currentTime = 1_000;
    const breaker = new ServiceCircuitBreaker({
      serviceName: "notification-service",
      failureThreshold: 2,
      resetTimeoutMs: 5_000,
      now: () => currentTime,
    });

    try {
      // Failure 1 and 2 trip the breaker to OPEN
      for (let i = 0; i < 2; i += 1) {
        await expect(
          fetchJsonWithResilience(mock.url, {
            serviceName: "notification-service",
            method: "GET",
            maxRetries: 0,
            circuitBreaker: breaker,
          })
        ).rejects.toBeInstanceOf(UpstreamHttpError);
      }

      expect(breaker.getState()).toBe("OPEN");
      expect(mock.getCalls()).toBe(2);

      // Immediate call short-circuits without hitting upstream server
      await expect(
        fetchJsonWithResilience(mock.url, {
          serviceName: "notification-service",
          method: "GET",
          circuitBreaker: breaker,
        })
      ).rejects.toBeInstanceOf(CircuitOpenError);
      expect(mock.getCalls()).toBe(2);

      // Advance clock past cooldown -> HALF_OPEN probe succeeds -> CLOSED
      currentTime += 5_500;
      shouldFail = false;
      expect(breaker.getState()).toBe("HALF_OPEN");

      const probeResult = await fetchJsonWithResilience<{ recovered: boolean }>(mock.url, {
        serviceName: "notification-service",
        method: "GET",
        circuitBreaker: breaker,
      });

      expect(probeResult).toEqual({ recovered: true });
      expect(breaker.getState()).toBe("CLOSED");
      expect(mock.getCalls()).toBe(3);
    } finally {
      await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    }
  });
});
