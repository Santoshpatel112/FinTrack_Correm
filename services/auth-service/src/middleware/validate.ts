import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import type { ValidationIssue } from "@fintrack/shared-contracts";
import { AppError } from "../utils/app-error";

export function validateBody<T>(schema: ZodSchema<T>) {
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
