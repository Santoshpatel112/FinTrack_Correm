import mongoose, { Schema, type Document } from "mongoose";

export interface ProcessedEventDocument extends Document {
  eventId: string;
  processedAt: Date;
}

const processedEventSchema = new Schema<ProcessedEventDocument>({
  eventId: { type: String, required: true, unique: true, index: true },
  processedAt: { type: Date, default: Date.now },
});

export const ProcessedEventModel = mongoose.model<ProcessedEventDocument>(
  "ProcessedEvent",
  processedEventSchema
);
