import type { NextFunction, Response } from "express";
import type { ApiErrorResponse } from "@fintrack/shared-contracts";
import { logger } from "../config/logger";
import type { GatewayRequest } from "./request-id";

export function notFoundHandler(req: GatewayRequest, res: Response): void {
  const payload: ApiErrorResponse = {
    success: false,
    message: `Gateway route ${req.method} ${req.originalUrl} not found`,
    errors: [],
    requestId: req.requestId,
  };
  res.status(404).json(payload);
}

export function errorHandler(
  err: unknown,
  req: GatewayRequest,
  res: Response,
  _next: NextFunction
): void {
  logger.error(
    {
      requestId: req.requestId,
      err: err instanceof Error ? { name: err.name, message: err.message } : err,
    },
    "Unhandled gateway error"
  );

  const payload: ApiErrorResponse = {
    success: false,
    message: "Internal gateway error",
    errors: [],
    requestId: req.requestId,
  };
  res.status(500).json(payload);
}
