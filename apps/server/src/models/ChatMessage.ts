import mongoose, { Schema, Document } from 'mongoose';
import { ChatMessage } from '@bulkup/shared';

export interface ChatMessageDocument extends Document, Omit<ChatMessage, 'id'> {}

const ChatMessageSchema = new Schema(
  {
    pairRequestId: { type: Schema.Types.Mixed, required: true, index: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const ChatMessageModel = mongoose.model<ChatMessageDocument>('ChatMessage', ChatMessageSchema);
