import type { NextFunction, Request, Response } from "express";
import type { ZodType, ZodTypeDef } from "zod";
import type { ValidationIssue } from "@fintrack/shared-contracts";
import { AppError } from "../utils/app-error";
import type { AuthenticatedRequest } from "./request-context";

export function validateBody<T>(schema: ZodType<T, ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const errors: ValidationIssue[] = parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        message: issue.message,
      }));
      next(new AppError(400, "Validation failed", errors));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T, ZodTypeDef, unknown>) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const errors: ValidationIssue[] = parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "query",
        message: issue.message,
      }));
      next(new AppError(400, "Invalid query parameters", errors));
      return;
    }
    req.validatedQuery = parsed.data;
    next();
  };
}
