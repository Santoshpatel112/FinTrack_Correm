import { z } from "zod";

const gatewayEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  GATEWAY_PORT: z.coerce.number().int().positive().default(4000),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  AUTH_SERVICE_URL: z.string().url().default("http://localhost:4001"),
  TRANSACTION_SERVICE_URL: z.string().url().default("http://localhost:4002"),
  NOTIFICATION_SERVICE_URL: z.string().url().default("http://localhost:4003"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(300),
  INTERNAL_SERVICE_TOKEN: z.string().optional(),
});

export type GatewayEnv = z.infer<typeof gatewayEnvSchema>;

export function loadGatewayEnv(rawEnv: NodeJS.ProcessEnv = process.env): GatewayEnv {
  const withTestDefaults: NodeJS.ProcessEnv =
    rawEnv.NODE_ENV === "test"
      ? {
          JWT_ACCESS_SECRET: "test-access-secret-minimum-32-chars",
          ...rawEnv,
        }
      : rawEnv;

  const parsed = gatewayEnvSchema.safeParse(withTestDefaults);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid API Gateway environment configuration: ${details}`);
  }
  return parsed.data;
}
