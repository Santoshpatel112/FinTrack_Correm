import type { NextFunction, Response } from "express";
import { AppError } from "../utils/app-error";
import type { AuthenticatedRequest } from "./request-context";

export function requireAdminMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  if (req.authenticatedUserRole !== "ADMIN") {
    next(new AppError(403, "Administrator privileges are required"));
    return;
  }
  next();
}
