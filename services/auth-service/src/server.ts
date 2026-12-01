import { createAuthAppWithService } from "./app";
import { connectAuthDatabase, disconnectAuthDatabase } from "./config/database";
import { loadAuthEnv } from "./config/env";
import { logger } from "./config/logger";

async function startServer(): Promise<void> {
  const env = loadAuthEnv();
  await connectAuthDatabase(env.AUTH_MONGO_URI);

  const { app, authService } = createAuthAppWithService({ env });
  await authService.ensureBootstrapAdmin();

  const server = app.listen(env.AUTH_SERVICE_PORT, () => {
    logger.info({ port: env.AUTH_SERVICE_PORT }, "Auth Service listening");
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down Auth Service");
    server.close(async () => {
      await disconnectAuthDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startServer().catch((error) => {
  logger.fatal({ err: error }, "Failed to start Auth Service");
  process.exit(1);
});
