import { logger } from "../config/logger";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

const IDEMPOTENT_METHODS = new Set(["GET", "HEAD", "OPTIONS", "PUT", "DELETE"]);
const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504]);

export interface CircuitBreakerOptions {
  serviceName: string;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  now?: () => number;
}

export class CircuitOpenError extends Error {
  public readonly serviceName: string;
  public readonly retryAfterMs: number;

  constructor(serviceName: string, retryAfterMs: number) {
    super(`Circuit breaker is open for ${serviceName}`);
    this.name = "CircuitOpenError";
    this.serviceName = serviceName;
    this.retryAfterMs = retryAfterMs;
  }
}

export class UpstreamHttpError extends Error {
  public readonly serviceName: string;
  public readonly statusCode: number;

  constructor(serviceName: string, statusCode: number, message?: string) {
    super(message ?? `${serviceName} returned HTTP ${statusCode}`);
    this.name = "UpstreamHttpError";
    this.serviceName = serviceName;
    this.statusCode = statusCode;
  }
}

export class ServiceCircuitBreaker {
  public readonly serviceName: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;

  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private halfOpenProbeActive = false;

  constructor(options: CircuitBreakerOptions) {
    this.serviceName = options.serviceName;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 15_000;
    this.now = options.now ?? (() => Date.now());
  }

  getState(): CircuitState {
    if (this.state === "OPEN" && this.now() - this.openedAtMs >= this.resetTimeoutMs) {
      this.state = "HALF_OPEN";
      this.halfOpenProbeActive = false;
    }
    return this.state;
  }

  canAttempt(): boolean {
    const currentState = this.getState();
    if (currentState === "CLOSED") return true;
    if (currentState === "HALF_OPEN" && !this.halfOpenProbeActive) {
      this.halfOpenProbeActive = true;
      return true;
    }
    return false;
  }

  remainingCooldownMs(): number {
    if (this.getState() !== "OPEN") return 0;
    return Math.max(0, this.resetTimeoutMs - (this.now() - this.openedAtMs));
  }

  recordSuccess(): void {
    const previousState = this.state;
    this.consecutiveFailures = 0;
    this.halfOpenProbeActive = false;
    this.state = "CLOSED";

    if (previousState !== "CLOSED") {
      logger.info(
        { service: this.serviceName, previousState },
        "Circuit breaker closed after successful probe"
      );
    }
  }

  recordFailure(): void {
    this.halfOpenProbeActive = false;
    this.consecutiveFailures += 1;

    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      const wasOpen = this.state === "OPEN";
      this.state = "OPEN";
      this.openedAtMs = this.now();

      if (!wasOpen) {
        logger.warn(
          {
            service: this.serviceName,
            failures: this.consecutiveFailures,
            resetTimeoutMs: this.resetTimeoutMs,
          },
          "Circuit breaker opened for downstream service"
        );
      }
    }
  }
}

export interface ResilientFetchOptions {
  serviceName: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  idempotent?: boolean;
  circuitBreaker?: ServiceCircuitBreaker;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableFailure(error: unknown): boolean {
  if (error instanceof UpstreamHttpError) {
    return RETRYABLE_STATUS_CODES.has(error.statusCode);
  }
  return true;
}

function shouldCountTowardBreaker(error: unknown): boolean {
  if (error instanceof UpstreamHttpError) {
    return error.statusCode >= 500 || error.statusCode === 429;
  }
  return true;
}

function computeJitteredBackoffMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  random: () => number
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  // Full jitter in [0.5, 1.0] avoids synchronized retry bursts across workers
  return Math.round(exponential * (0.5 + random() * 0.5));
}

export async function fetchJsonWithResilience<T>(
  url: string,
  options: ResilientFetchOptions
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const isSafeToRetry = options.idempotent ?? IDEMPOTENT_METHODS.has(method);
  const maxRetries = isSafeToRetry ? (options.maxRetries ?? 2) : 0;
  const timeoutMs = options.timeoutMs ?? 4_000;
  const baseDelayMs = options.baseDelayMs ?? 100;
  const maxDelayMs = options.maxDelayMs ?? 1_500;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const breaker = options.circuitBreaker;

  if (breaker && !breaker.canAttempt()) {
    throw new CircuitOpenError(options.serviceName, breaker.remainingCooldownMs());
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(url, {
        method,
        headers: options.headers,
        body: options.body,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        throw new UpstreamHttpError(options.serviceName, response.status);
      }

      const payload = (await response.json()) as { success: boolean; data: T };
      if (!payload.success) {
        throw new UpstreamHttpError(
          options.serviceName,
          502,
          `${options.serviceName} returned unsuccessful envelope`
        );
      }

      breaker?.recordSuccess();
      return payload.data;
    } catch (error) {
      lastError = error;

      const hasMoreAttempts = attempt < maxRetries;
      if (!hasMoreAttempts || !isRetryableFailure(error)) {
        break;
      }

      const backoffMs = computeJitteredBackoffMs(attempt, baseDelayMs, maxDelayMs, random);
      logger.warn(
        {
          service: options.serviceName,
          method,
          attempt: attempt + 1,
          backoffMs,
          err: error instanceof Error ? error.message : String(error),
        },
        "Retrying failed downstream HTTP call"
      );
      await sleep(backoffMs);
    }
  }

  if (breaker) {
    if (shouldCountTowardBreaker(lastError)) {
      breaker.recordFailure();
    } else {
      // A 4xx response proves the upstream process is reachable
      breaker.recordSuccess();
    }
  }

  throw lastError;
}
