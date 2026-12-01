import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import {
  AUTHENTICATED_USER_EMAIL_HEADER,
  AUTHENTICATED_USER_ID_HEADER,
  INTERNAL_SERVICE_TOKEN_HEADER,
} from "@fintrack/shared-contracts";
import type { NotificationEnv } from "../config/env";
import { AppError } from "../utils/app-error";
import type { AuthenticatedRequest } from "./request-context";

interface AccessTokenClaims {
  sub: string;
  email?: string;
  tokenType: string;
}

export function createAuthenticateMiddleware(env: NotificationEnv) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const internalToken = req.header(INTERNAL_SERVICE_TOKEN_HEADER);
    const gatewayUserId = req.header(AUTHENTICATED_USER_ID_HEADER);

    if (gatewayUserId && (!env.INTERNAL_SERVICE_TOKEN || internalToken === env.INTERNAL_SERVICE_TOKEN)) {
      req.authenticatedUserId = gatewayUserId;
      req.authenticatedUserEmail = req.header(AUTHENTICATED_USER_EMAIL_HEADER) ?? undefined;
      next();
      return;
    }

    const authHeader = req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      next(new AppError(401, "Authentication required"));
      return;
    }

    const token = authHeader.slice(7).trim();
    try {
      const claims = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenClaims;
      if (claims.tokenType !== "access" || !claims.sub) {
        throw new AppError(401, "Invalid access token");
      }
      req.authenticatedUserId = claims.sub;
      req.authenticatedUserEmail = claims.email;
      next();
    } catch {
      next(new AppError(401, "Invalid or expired access token"));
    }
  };
}
