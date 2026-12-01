import mongoose, { Schema, type Document } from "mongoose";

export interface NotificationDocument extends Document {
  userId: string;
  transactionId: string;
  eventId: string;
  title: string;
  message: string;
  amount: number;
  thresholdAtTrigger: number;
  category: string;
  isRead: boolean;
  readAt?: Date;
  occurredAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<NotificationDocument>(
  {
    userId: { type: String, required: true, index: true },
    transactionId: { type: String, required: true },
    eventId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    amount: { type: Number, required: true },
    thresholdAtTrigger: { type: Number, required: true },
    category: { type: String, required: true },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
    occurredAt: { type: Date, required: true },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

export const NotificationModel = mongoose.model<NotificationDocument>(
  "Notification",
  notificationSchema
);
