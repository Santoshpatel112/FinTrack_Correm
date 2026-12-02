import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import {
  AUTHENTICATED_USER_EMAIL_HEADER,
  AUTHENTICATED_USER_ID_HEADER,
  AUTHENTICATED_USER_ROLE_HEADER,
  INTERNAL_SERVICE_TOKEN_HEADER,
  REQUEST_ID_HEADER,
  type UserRole,
} from "@fintrack/shared-contracts";
import { logger } from "../config/logger";

export interface GatewayRequest extends Request {
  requestId?: string;
  authenticatedUser?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

export function requestIdMiddleware(
  req: GatewayRequest,
  res: Response,
  next: NextFunction
): void {
  // Strip client-supplied identity headers to prevent header spoofing downstream
  delete req.headers[AUTHENTICATED_USER_ID_HEADER];
  delete req.headers[AUTHENTICATED_USER_EMAIL_HEADER];
  delete req.headers[AUTHENTICATED_USER_ROLE_HEADER];
  delete req.headers[INTERNAL_SERVICE_TOKEN_HEADER];

  const rawIncomingId: unknown = req.header(REQUEST_ID_HEADER);
  const incomingId = Array.isArray(rawIncomingId) ? rawIncomingId[0] : rawIncomingId;
  const requestId =
    typeof incomingId === "string" && incomingId.trim().length > 0
      ? incomingId.trim()
      : randomUUID();

  req.requestId = requestId;
  req.headers[REQUEST_ID_HEADER] = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);

  const startedAt = Date.now();
  res.on("finish", () => {
    logger.info(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
        userId: req.authenticatedUser?.id,
      },
      "Gateway request completed"
    );
  });

  next();
}
