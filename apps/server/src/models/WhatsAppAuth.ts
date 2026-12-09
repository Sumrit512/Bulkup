import mongoose, { Schema, Document } from 'mongoose';

export interface WhatsAppAuthDocument extends Document {
  key: string;
  type: string;
  itemId: string;
  data: string;
}

const WhatsAppAuthSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    type: { type: String, required: true, index: true },
    itemId: { type: String, default: '' },
    data: { type: String, required: true },
  },
  {
    timestamps: true,
  }
);

export const WhatsAppAuthModel = mongoose.model<WhatsAppAuthDocument>('WhatsAppAuth', WhatsAppAuthSchema);
