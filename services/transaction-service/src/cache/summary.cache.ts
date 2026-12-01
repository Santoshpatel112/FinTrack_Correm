import Redis from "ioredis";
import type { MonthlySummaryResponse } from "@fintrack/shared-contracts";
import { logger } from "../config/logger";

export interface ISummaryCache {
  get(userId: string, month: string): Promise<MonthlySummaryResponse | null>;
  set(userId: string, month: string, summary: MonthlySummaryResponse): Promise<void>;
  invalidateMonths(userId: string, months: string[]): Promise<void>;
  isConnected(): boolean;
  close(): Promise<void>;
}

export function buildSummaryCacheKey(userId: string, month: string): string {
  return `fintrack:summary:${userId}:${month}`;
}

export class NoopSummaryCache implements ISummaryCache {
  async get(): Promise<MonthlySummaryResponse | null> {
    return null;
  }

  async set(): Promise<void> {
    return Promise.resolve();
  }

  async invalidateMonths(): Promise<void> {
    return Promise.resolve();
  }

  isConnected(): boolean {
    return false;
  }

  async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class RedisSummaryCache implements ISummaryCache {
  private readonly client: Redis;

  constructor(
    redisUrl: string,
    private readonly ttlSeconds: number = 300
  ) {
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    });

    this.client.on("error", (err) => {
      logger.warn({ err: err.message }, "Redis cache connection error");
    });
  }

  async connect(): Promise<void> {
    try {
      await this.client.connect();
      logger.info("Transaction Service connected to Redis summary cache");
    } catch (error) {
      logger.warn(
        { err: error instanceof Error ? error.message : error },
        "Redis summary cache unavailable; continuing without cache"
      );
    }
  }

  isConnected(): boolean {
    return this.client.status === "ready";
  }

  async get(userId: string, month: string): Promise<MonthlySummaryResponse | null> {
    if (!this.isConnected()) {
      return null;
    }

    const cacheKey = buildSummaryCacheKey(userId, month);
    try {
      const cachedPayload = await this.client.get(cacheKey);
      if (!cachedPayload) {
        return null;
      }
      return JSON.parse(cachedPayload) as MonthlySummaryResponse;
    } catch (error) {
      logger.warn(
        { cacheKey, err: error instanceof Error ? error.message : error },
        "Failed reading monthly summary from Redis; falling back to database"
      );
      return null;
    }
  }

  async set(userId: string, month: string, summary: MonthlySummaryResponse): Promise<void> {
    if (!this.isConnected()) {
      return;
    }

    const cacheKey = buildSummaryCacheKey(userId, month);
    try {
      await this.client.set(cacheKey, JSON.stringify(summary), "EX", this.ttlSeconds);
    } catch (error) {
      logger.warn(
        { cacheKey, err: error instanceof Error ? error.message : error },
        "Failed writing monthly summary to Redis"
      );
    }
  }

  async invalidateMonths(userId: string, months: string[]): Promise<void> {
    if (!this.isConnected()) {
      return;
    }

    const uniqueKeys = Array.from(
      new Set(months.filter(Boolean).map((month) => buildSummaryCacheKey(userId, month)))
    );
    if (uniqueKeys.length === 0) {
      return;
    }

    try {
      await this.client.del(...uniqueKeys);
    } catch (error) {
      logger.warn(
        { cacheKeys: uniqueKeys, err: error instanceof Error ? error.message : error },
        "Failed invalidating monthly summary cache keys"
      );
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}
