import mongoose, { Schema, type Document } from "mongoose";

export interface ThresholdSettingDocument extends Document {
  userId: string;
  expenseAlertThreshold: number;
  createdAt: Date;
  updatedAt: Date;
}

const thresholdSettingSchema = new Schema<ThresholdSettingDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    expenseAlertThreshold: { type: Number, required: true, min: 0.01 },
  },
  {
    timestamps: true,
  }
);

export const ThresholdSettingModel = mongoose.model<ThresholdSettingDocument>(
  "ThresholdSetting",
  thresholdSettingSchema
);
