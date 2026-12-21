import mongoose, { Schema, Document } from 'mongoose';
import { ChatMessage } from '@bulkup/shared';

export interface ChatMessageDocument extends Document, Omit<ChatMessage, 'id'> {}

const ChatMessageSchema = new Schema(
  {
    pairRequestId: { type: Schema.Types.Mixed, required: true, index: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, default: '' },
    clientId: { type: String },
    type: { type: String, enum: ['text', 'items', 'location', 'upi', 'status', 'system', 'split', 'image', 'order_host', 'order_mode', 'order_items', 'order_quote', 'order_payment', 'order_status', 'review'], default: 'text' },
    payload: { type: Schema.Types.Mixed, default: null },
    replyTo: { type: String, default: null },
    status: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    /** Stored but never delivered: the recipient had blocked the sender. */
    suppressed: { type: Boolean, default: false },
    /** Optional. When set, only these users may see the message (e.g. a review card for the rated person). */
    visibleTo: { type: [String], default: undefined },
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

ChatMessageSchema.index({ pairRequestId: 1, createdAt: 1 });
ChatMessageSchema.index(
  { pairRequestId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } }
);

export const ChatMessageModel = mongoose.model<ChatMessageDocument>('ChatMessage', ChatMessageSchema);
