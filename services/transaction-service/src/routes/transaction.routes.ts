import { Router } from "express";
import {
  createTransactionSchema,
  monthlySummaryQuerySchema,
  transactionFilterSchema,
  updateTransactionSchema,
} from "@fintrack/shared-contracts";
import type { TransactionEnv } from "../config/env";
import type { TransactionController } from "../controllers/transaction.controller";
import { createAuthenticateMiddleware } from "../middleware/authenticate";
import { requireAdminMiddleware } from "../middleware/require-admin";
import { validateBody, validateQuery } from "../middleware/validate";

export function createTransactionRouter(
  controller: TransactionController,
  env: TransactionEnv
): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(env);

  router.use(authenticate);

  // Register static paths before /:id so "summary" and "admin" are never parsed as IDs
  router.get("/admin/stats", requireAdminMiddleware, controller.adminStats);
  router.get("/summary", validateQuery(monthlySummaryQuerySchema), controller.summary);
  router.get("/", validateQuery(transactionFilterSchema), controller.list);
  router.post("/", validateBody(createTransactionSchema), controller.create);
  router.put("/:id", validateBody(updateTransactionSchema), controller.update);
  router.delete("/:id", controller.remove);

  return router;
}
