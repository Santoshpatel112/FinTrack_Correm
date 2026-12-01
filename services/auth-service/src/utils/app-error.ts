import type { ValidationIssue } from "@fintrack/shared-contracts";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errors: ValidationIssue[];

  constructor(statusCode: number, message: string, errors: ValidationIssue[] = []) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errors = errors;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
