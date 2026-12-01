import { Router } from "express";
import { loginSchema, refreshTokenSchema, registerSchema } from "@fintrack/shared-contracts";
import type { AuthEnv } from "../config/env";
import type { AuthController } from "../controllers/auth.controller";
import { createAuthenticateMiddleware } from "../middleware/authenticate";
import { requireAdminMiddleware } from "../middleware/require-admin";
import { validateBody } from "../middleware/validate";

export function createAuthRouter(controller: AuthController, env: AuthEnv): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(env);

  router.post("/register", validateBody(registerSchema), controller.register);
  router.post("/login", validateBody(loginSchema), controller.login);
  router.post("/refresh", validateBody(refreshTokenSchema), controller.refresh);
  router.post("/logout", validateBody(refreshTokenSchema), controller.logout);
  router.get("/me", authenticate, controller.me);
  router.get("/admin/users", authenticate, requireAdminMiddleware, controller.listUsers);

  return router;
}
