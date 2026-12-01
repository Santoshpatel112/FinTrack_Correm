import mongoose from "mongoose";
import { logger } from "./logger";

export async function connectNotificationDatabase(mongoUri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri);
  logger.info("Connected to Notification Service MongoDB database");
}

export async function disconnectNotificationDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info("Disconnected from Notification Service MongoDB database");
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
