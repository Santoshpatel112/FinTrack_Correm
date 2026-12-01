import { z } from "zod";

const notificationEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  NOTIFICATION_SERVICE_PORT: z.coerce.number().int().positive().default(4003),
  NOTIFICATION_MONGO_URI: z
    .string()
    .min(1)
    .default("mongodb://localhost:27017/fintrack_notifications"),
  RABBITMQ_URL: z.string().min(1).default("amqp://guest:guest@localhost:5672"),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  DEFAULT_EXPENSE_THRESHOLD: z.coerce.number().positive().default(10000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  INTERNAL_SERVICE_TOKEN: z.string().optional(),
});

export type NotificationEnv = z.infer<typeof notificationEnvSchema>;

export function loadNotificationEnv(rawEnv: NodeJS.ProcessEnv = process.env): NotificationEnv {
  const withTestDefaults: NodeJS.ProcessEnv =
    rawEnv.NODE_ENV === "test"
      ? {
          JWT_ACCESS_SECRET: "test-access-secret-minimum-32-chars",
          ...rawEnv,
        }
      : rawEnv;

  const parsed = notificationEnvSchema.safeParse(withTestDefaults);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid Notification Service environment configuration: ${details}`);
  }
  return parsed.data;
}
