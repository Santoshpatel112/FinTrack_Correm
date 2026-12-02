import { Router, type Response } from "express";
import {
  AUTHENTICATED_USER_EMAIL_HEADER,
  AUTHENTICATED_USER_ID_HEADER,
  AUTHENTICATED_USER_ROLE_HEADER,
  INTERNAL_SERVICE_TOKEN_HEADER,
  REQUEST_ID_HEADER,
  type AdminNotificationStats,
  type AdminOverviewResponse,
  type AdminTransactionStats,
  type AdminUsersResponse,
  type ApiErrorResponse,
} from "@fintrack/shared-contracts";
import type { GatewayEnv } from "../config/env";
import { logger } from "../config/logger";
import type { GatewayRequest } from "../middleware/request-id";
import {
  CircuitOpenError,
  ServiceCircuitBreaker,
  fetchJsonWithResilience,
} from "../utils/resilient-http";

export interface DownstreamBreakers {
  auth: ServiceCircuitBreaker;
  transaction: ServiceCircuitBreaker;
  notification: ServiceCircuitBreaker;
}

export function createDownstreamBreakers(): DownstreamBreakers {
  return {
    auth: new ServiceCircuitBreaker({ serviceName: "auth-service" }),
    transaction: new ServiceCircuitBreaker({ serviceName: "transaction-service" }),
    notification: new ServiceCircuitBreaker({ serviceName: "notification-service" }),
  };
}

async function fetchServiceJson<T>(
  url: string,
  req: GatewayRequest,
  env: GatewayEnv,
  serviceName: string,
  breaker: ServiceCircuitBreaker
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (req.requestId) {
    headers[REQUEST_ID_HEADER] = req.requestId;
  }
  if (req.authenticatedUser) {
    headers[AUTHENTICATED_USER_ID_HEADER] = req.authenticatedUser.id;
    headers[AUTHENTICATED_USER_EMAIL_HEADER] = req.authenticatedUser.email;
    headers[AUTHENTICATED_USER_ROLE_HEADER] = req.authenticatedUser.role;
  }
  if (env.INTERNAL_SERVICE_TOKEN) {
    headers[INTERNAL_SERVICE_TOKEN_HEADER] = env.INTERNAL_SERVICE_TOKEN;
  }

  return fetchJsonWithResilience<T>(url, {
    serviceName,
    method: "GET",
    headers,
    timeoutMs: 4_000,
    maxRetries: 2,
    circuitBreaker: breaker,
  });
}

export function createAdminRouter(
  env: GatewayEnv,
  breakers: DownstreamBreakers = createDownstreamBreakers()
): Router {
  const router = Router();

  router.get("/overview", async (req: GatewayRequest, res: Response) => {
    try {
      const [usersData, transactionStats, notificationStats] = await Promise.all([
        fetchServiceJson<AdminUsersResponse>(
          `${env.AUTH_SERVICE_URL}/admin/users`,
          req,
          env,
          "auth-service",
          breakers.auth
        ),
        fetchServiceJson<AdminTransactionStats>(
          `${env.TRANSACTION_SERVICE_URL}/transactions/admin/stats`,
          req,
          env,
          "transaction-service",
          breakers.transaction
        ),
        fetchServiceJson<AdminNotificationStats>(
          `${env.NOTIFICATION_SERVICE_URL}/notifications/admin/stats`,
          req,
          env,
          "notification-service",
          breakers.notification
        ),
      ]);

      const overview: AdminOverviewResponse = {
        totalUsers: usersData.totalUsers,
        users: usersData.users,
        transactionStats,
        notificationStats,
      };

      res.status(200).json({
        success: true,
        data: overview,
      });
    } catch (error) {
      const isCircuitOpen = error instanceof CircuitOpenError;
      logger.error(
        {
          requestId: req.requestId,
          circuitOpen: isCircuitOpen,
          err: error instanceof Error ? error.message : error,
        },
        "Failed aggregating admin overview from microservices"
      );

      const payload: ApiErrorResponse = {
        success: false,
        message: isCircuitOpen
          ? "Upstream service temporarily unavailable (circuit breaker open)"
          : "Unable to load admin platform overview",
        errors: [],
        requestId: req.requestId,
      };
      res.status(isCircuitOpen ? 503 : 502).json(payload);
    }
  });

  return router;
}
