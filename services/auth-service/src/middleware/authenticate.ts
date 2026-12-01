import type { NextFunction, Response } from "express";
import {
  AUTHENTICATED_USER_EMAIL_HEADER,
  AUTHENTICATED_USER_ID_HEADER,
  INTERNAL_SERVICE_TOKEN_HEADER,
} from "@fintrack/shared-contracts";
import type { AuthEnv } from "../config/env";
import { AppError } from "../utils/app-error";
import { verifyAccessToken } from "../utils/jwt";
import type { AuthenticatedRequest } from "./request-context";

export function createAuthenticateMiddleware(env: AuthEnv) {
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
      const claims = verifyAccessToken(token, env.JWT_ACCESS_SECRET);
      req.authenticatedUserId = claims.sub;
      req.authenticatedUserEmail = claims.email;
      next();
    } catch (error) {
      next(error);
    }
  };
}
