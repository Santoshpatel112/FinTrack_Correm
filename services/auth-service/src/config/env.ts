import { z } from "zod";

const authEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  AUTH_SERVICE_PORT: z.coerce.number().int().positive().default(4001),
  AUTH_MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/fintrack_users"),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default("7d"),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
  INTERNAL_SERVICE_TOKEN: z.string().optional(),
  ADMIN_BOOTSTRAP_NAME: z.string().default("FinTrack Admin"),
  ADMIN_BOOTSTRAP_EMAIL: z.string().email().optional().or(z.literal("")),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().min(8).optional().or(z.literal("")),
});

export type AuthEnv = z.infer<typeof authEnvSchema>;

export function loadAuthEnv(rawEnv: NodeJS.ProcessEnv = process.env): AuthEnv {
  const withTestDefaults: NodeJS.ProcessEnv =
    rawEnv.NODE_ENV === "test"
      ? {
          JWT_ACCESS_SECRET: "test-access-secret-minimum-32-chars",
          JWT_REFRESH_SECRET: "test-refresh-secret-minimum-32-chars",
          BCRYPT_SALT_ROUNDS: "4",
          ...rawEnv,
        }
      : rawEnv;

  const parsed = authEnvSchema.safeParse(withTestDefaults);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid Auth Service environment configuration: ${details}`);
  }
  return parsed.data;
}
