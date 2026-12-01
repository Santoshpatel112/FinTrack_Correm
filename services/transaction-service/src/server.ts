import { createTransactionApp } from "./app";
import { NoopSummaryCache, RedisSummaryCache } from "./cache/summary.cache";
import { connectTransactionDatabase, disconnectTransactionDatabase } from "./config/database";
import { loadTransactionEnv } from "./config/env";
import { logger } from "./config/logger";
import { RabbitMqEventPublisher } from "./messaging/rabbitmq.publisher";

async function startServer(): Promise<void> {
  const env = loadTransactionEnv();
  await connectTransactionDatabase(env.TRANSACTION_MONGO_URI);

  const eventPublisher = new RabbitMqEventPublisher(env.RABBITMQ_URL);
  await eventPublisher.connect();

  const summaryCache = env.REDIS_URL
    ? new RedisSummaryCache(env.REDIS_URL, env.SUMMARY_CACHE_TTL_SECONDS)
    : new NoopSummaryCache();

  if (summaryCache instanceof RedisSummaryCache) {
    await summaryCache.connect();
  }

  const app = createTransactionApp({ env, eventPublisher, summaryCache });
  const server = app.listen(env.TRANSACTION_SERVICE_PORT, () => {
    logger.info({ port: env.TRANSACTION_SERVICE_PORT }, "Transaction Service listening");
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down Transaction Service");
    server.close(async () => {
      await summaryCache.close();
      await eventPublisher.close();
      await disconnectTransactionDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((error) => {
  logger.fatal({ err: error }, "Failed to start Transaction Service");
  process.exit(1);
});
