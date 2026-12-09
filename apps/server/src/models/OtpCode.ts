import mongoose, { Schema, Document } from 'mongoose';

export interface OtpCodeDocument extends Document {
  phone: string;
  codeHash: string;
  attempts: number;
  lastSentAt: Date;
  expiresAt: Date;
}

const OtpCodeSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
  }
);

OtpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 });

export const OtpCodeModel = mongoose.model<OtpCodeDocument>('OtpCode', OtpCodeSchema);
