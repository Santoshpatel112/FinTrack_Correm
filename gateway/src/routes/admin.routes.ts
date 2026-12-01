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

async function fetchServiceJson<T>(
  url: string,
  req: GatewayRequest,
  env: GatewayEnv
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

  const response = await fetch(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Upstream admin request to ${url} failed with HTTP ${response.status}`);
  }

  const json = (await response.json()) as { success: boolean; data: T };
  if (!json.success) {
    throw new Error(`Upstream admin request to ${url} returned unsuccessful response`);
  }

  return json.data;
}

export function createAdminRouter(env: GatewayEnv): Router {
  const router = Router();

  router.get("/overview", async (req: GatewayRequest, res: Response) => {
    try {
      const [usersData, transactionStats, notificationStats] = await Promise.all([
        fetchServiceJson<AdminUsersResponse>(`${env.AUTH_SERVICE_URL}/admin/users`, req, env),
        fetchServiceJson<AdminTransactionStats>(
          `${env.TRANSACTION_SERVICE_URL}/transactions/admin/stats`,
          req,
          env
        ),
        fetchServiceJson<AdminNotificationStats>(
          `${env.NOTIFICATION_SERVICE_URL}/notifications/admin/stats`,
          req,
          env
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
      logger.error(
        {
          requestId: req.requestId,
          err: error instanceof Error ? error.message : error,
        },
        "Failed aggregating admin overview from microservices"
      );

      const payload: ApiErrorResponse = {
        success: false,
        message: "Unable to load admin platform overview",
        errors: [],
        requestId: req.requestId,
      };
      res.status(502).json(payload);
    }
  });

  return router;
}
