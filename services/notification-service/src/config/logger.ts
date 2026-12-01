import pino from "pino";

export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : (process.env.LOG_LEVEL ?? "info"),
  base: { service: "notification-service" },
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "*.token", "*.password"],
    censor: "[REDACTED]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
