import type { ClientRequest } from "node:http";
import type { Request, Response } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import {
  AUTHENTICATED_USER_EMAIL_HEADER,
  AUTHENTICATED_USER_ID_HEADER,
  AUTHENTICATED_USER_ROLE_HEADER,
  INTERNAL_SERVICE_TOKEN_HEADER,
  REQUEST_ID_HEADER,
  type ApiErrorResponse,
} from "@fintrack/shared-contracts";
import type { GatewayEnv } from "../config/env";
import { logger } from "../config/logger";
import type { GatewayRequest } from "../middleware/request-id";

function buildServiceProxy(
  serviceName: string,
  target: string,
  pathRewrite: (path: string, req: GatewayRequest) => string,
  env: GatewayEnv
) {
  return createProxyMiddleware<GatewayRequest, Response>({
    target,
    changeOrigin: true,
    pathRewrite,
    proxyTimeout: 15_000,
    timeout: 15_000,
    on: {
      proxyReq: (proxyReq: ClientRequest, req: GatewayRequest) => {
        if (req.requestId) {
          proxyReq.setHeader(REQUEST_ID_HEADER, req.requestId);
        }
        if (req.authenticatedUser) {
          proxyReq.setHeader(AUTHENTICATED_USER_ID_HEADER, req.authenticatedUser.id);
          proxyReq.setHeader(AUTHENTICATED_USER_EMAIL_HEADER, req.authenticatedUser.email);
          proxyReq.setHeader(AUTHENTICATED_USER_ROLE_HEADER, req.authenticatedUser.role);
        }
        if (env.INTERNAL_SERVICE_TOKEN) {
          proxyReq.setHeader(INTERNAL_SERVICE_TOKEN_HEADER, env.INTERNAL_SERVICE_TOKEN);
        }
      },
      error: (err: Error, req: Request, res: Response | unknown) => {
        const gatewayReq = req as GatewayRequest;
        logger.error(
          {
            requestId: gatewayReq.requestId,
            targetService: serviceName,
            err: { name: err.name, message: err.message },
          },
          "Proxy error forwarding request to downstream service"
        );

        const expressRes = res as Response;
        if (typeof expressRes.status === "function" && !expressRes.headersSent) {
          const payload: ApiErrorResponse = {
            success: false,
            message: `${serviceName} is currently unavailable`,
            errors: [],
            requestId: gatewayReq.requestId,
          };
          expressRes.status(502).json(payload);
        }
      },
    },
  });
}

export function createServiceProxies(env: GatewayEnv) {
  const authProxy = buildServiceProxy(
    "auth-service",
    env.AUTH_SERVICE_URL,
    (_path, req) => req.originalUrl.replace(/^\/api\/auth/, "") || "/",
    env
  );

  const transactionProxy = buildServiceProxy(
    "transaction-service",
    env.TRANSACTION_SERVICE_URL,
    (_path, req) => req.originalUrl.replace(/^\/api\/transactions/, "/transactions"),
    env
  );

  const notificationProxy = buildServiceProxy(
    "notification-service",
    env.NOTIFICATION_SERVICE_URL,
    (_path, req) =>
      req.originalUrl
        .replace(/^\/api\/notifications\/settings/, "/settings")
        .replace(/^\/api\/notifications/, "/notifications"),
    env
  );

  const settingsProxy = buildServiceProxy(
    "notification-service",
    env.NOTIFICATION_SERVICE_URL,
    (_path, req) => req.originalUrl.replace(/^\/api\/settings/, "/settings"),
    env
  );

  const socketIoProxy = createProxyMiddleware<GatewayRequest, Response>({
    target: env.NOTIFICATION_SERVICE_URL,
    changeOrigin: true,
    ws: true,
    on: {
      proxyReq: (proxyReq: ClientRequest, req: GatewayRequest) => {
        if (req.requestId) {
          proxyReq.setHeader(REQUEST_ID_HEADER, req.requestId);
        }
      },
      error: (err: Error, req: Request) => {
        const gatewayReq = req as GatewayRequest;
        logger.error(
          {
            requestId: gatewayReq.requestId,
            targetService: "notification-service-ws",
            err: { name: err.name, message: err.message },
          },
          "Socket.IO proxy error"
        );
      },
    },
  });

  return {
    authProxy,
    transactionProxy,
    notificationProxy,
    settingsProxy,
    socketIoProxy,
  };
}
