import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import type { AccessTokenClaims, ApiErrorResponse, UserRole } from "@fintrack/shared-contracts";
import type { GatewayEnv } from "../config/env";
import type { GatewayRequest } from "./request-id";

export function createJwtAuthMiddleware(env: GatewayEnv) {
  return (req: GatewayRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Missing or malformed Authorization header",
        errors: [],
        requestId: req.requestId,
      };
      res.status(401).json(payload);
      return;
    }

    const token = authHeader.slice(7).trim();
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenClaims;
      if (decoded.tokenType !== "access" || !decoded.sub) {
        throw new Error("Invalid token type");
      }
      const role: UserRole = decoded.role === "ADMIN" ? "ADMIN" : "USER";
      req.authenticatedUser = {
        id: decoded.sub,
        email: decoded.email ?? "",
        role,
      };
      next();
    } catch {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Invalid or expired access token",
        errors: [],
        requestId: req.requestId,
      };
      res.status(401).json(payload);
    }
  };
}
