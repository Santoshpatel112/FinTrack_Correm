import { createGatewayAppWithProxies } from "./app";
import { loadGatewayEnv } from "./config/env";
import { logger } from "./config/logger";

function startGateway(): void {
  const env = loadGatewayEnv();
  const { app, proxies } = createGatewayAppWithProxies(env);

  const server = app.listen(env.GATEWAY_PORT, () => {
    logger.info({ port: env.GATEWAY_PORT }, "API Gateway listening");
  });

  server.on("upgrade", (req, socket, head) => {
    if (req.url?.startsWith("/socket.io")) {
      void proxies.socketIoProxy.upgrade(req, socket as never, head);
    }
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down API Gateway");
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startGateway();
