import mongoose from "mongoose";
import { logger } from "./logger";

export async function connectAuthDatabase(mongoUri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });
  logger.info("Connected to Auth Service MongoDB database");
}

export async function disconnectAuthDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info("Disconnected from Auth Service MongoDB database");
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
