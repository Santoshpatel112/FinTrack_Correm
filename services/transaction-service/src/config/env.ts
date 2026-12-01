import { z } from "zod";

const transactionEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  TRANSACTION_SERVICE_PORT: z.coerce.number().int().positive().default(4002),
  TRANSACTION_MONGO_URI: z
    .string()
    .min(1)
    .default("mongodb://localhost:27017/fintrack_transactions"),
  RABBITMQ_URL: z.string().min(1).default("amqp://guest:guest@localhost:5672"),
  REDIS_URL: z.string().optional(),
  SUMMARY_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  INTERNAL_SERVICE_TOKEN: z.string().optional(),
});

export type TransactionEnv = z.infer<typeof transactionEnvSchema>;

export function loadTransactionEnv(rawEnv: NodeJS.ProcessEnv = process.env): TransactionEnv {
  const withTestDefaults: NodeJS.ProcessEnv =
    rawEnv.NODE_ENV === "test"
      ? {
          JWT_ACCESS_SECRET: "test-access-secret-minimum-32-chars",
          ...rawEnv,
        }
      : rawEnv;

  const parsed = transactionEnvSchema.safeParse(withTestDefaults);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid Transaction Service environment configuration: ${details}`);
  }
  return parsed.data;
}
