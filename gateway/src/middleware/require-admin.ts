import type { NextFunction, Response } from "express";
import type { ApiErrorResponse } from "@fintrack/shared-contracts";
import type { GatewayRequest } from "./request-id";

export function requireAdminMiddleware(
  req: GatewayRequest,
  res: Response,
  next: NextFunction
): void {
  if (req.authenticatedUser?.role !== "ADMIN") {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Administrator privileges are required",
      errors: [],
      requestId: req.requestId,
    };
    res.status(403).json(payload);
    return;
  }
  next();
}
