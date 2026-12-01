import { Router } from "express";
import { notificationQuerySchema, updateThresholdSchema } from "@fintrack/shared-contracts";
import type { NotificationEnv } from "../config/env";
import type { NotificationController } from "../controllers/notification.controller";
import { createAuthenticateMiddleware } from "../middleware/authenticate";
import { validateBody, validateQuery } from "../middleware/validate";

export function createNotificationRouter(
  controller: NotificationController,
  env: NotificationEnv
): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(env);

  router.use(authenticate);

  router.get(
    "/notifications",
    validateQuery(notificationQuerySchema),
    controller.listNotifications
  );
  router.patch("/notifications/:id/read", controller.markRead);
  router.get("/settings/threshold", controller.getThreshold);
  router.put(
    "/settings/threshold",
    validateBody(updateThresholdSchema),
    controller.updateThreshold
  );

  return router;
}
