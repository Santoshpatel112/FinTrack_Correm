import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { REQUEST_ID_HEADER, type UserRole } from "@fintrack/shared-contracts";
import { logger } from "../config/logger";

export interface AuthenticatedRequest extends Request {
  requestId?: string;
  authenticatedUserId?: string;
  authenticatedUserEmail?: string;
  authenticatedUserRole?: UserRole;
  validatedQuery?: unknown;
}

export function requestContextMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const incomingId = req.header(REQUEST_ID_HEADER);
  const requestId = incomingId && incomingId.trim().length > 0 ? incomingId.trim() : randomUUID();

  req.requestId = requestId;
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
        userId: req.authenticatedUserId,
      },
      "HTTP request completed"
    );
  });

  next();
}
