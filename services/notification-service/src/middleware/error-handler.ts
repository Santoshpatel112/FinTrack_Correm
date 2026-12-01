import type { NextFunction, Response } from "express";
import type { ApiErrorResponse } from "@fintrack/shared-contracts";
import { logger } from "../config/logger";
import { AppError } from "../utils/app-error";
import type { AuthenticatedRequest } from "./request-context";

export function notFoundHandler(req: AuthenticatedRequest, res: Response): void {
  const payload: ApiErrorResponse = {
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
    errors: [],
    requestId: req.requestId,
  };
  res.status(404).json(payload);
}

export function errorHandler(
  err: unknown,
  req: AuthenticatedRequest,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    const payload: ApiErrorResponse = {
      success: false,
      message: err.message,
      errors: err.errors,
      requestId: req.requestId,
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  logger.error(
    {
      requestId: req.requestId,
      err: err instanceof Error ? { name: err.name, message: err.message } : err,
    },
    "Unhandled error in notification-service"
  );

  const payload: ApiErrorResponse = {
    success: false,
    message: "Internal server error",
    errors: [],
    requestId: req.requestId,
  };
  res.status(500).json(payload);
}
