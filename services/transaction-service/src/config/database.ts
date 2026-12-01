import mongoose from "mongoose";
import { logger } from "./logger";

export async function connectTransactionDatabase(mongoUri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });
  logger.info("Connected to Transaction Service MongoDB database");
}

export async function disconnectTransactionDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info("Disconnected from Transaction Service MongoDB database");
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
