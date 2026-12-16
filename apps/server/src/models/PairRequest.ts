import mongoose, { Schema, Document } from 'mongoose';
import { PairRequest } from '@bulkup/shared';

export interface PairRequestDocument extends Document, Omit<PairRequest, 'id'> {}

const PairRequestSchema = new Schema(
  {
    pingId: { type: Schema.Types.ObjectId, ref: 'Ping', required: true, index: true },
    requesterId: { type: String, required: true, index: true },
    requesterName: { type: String, required: true },
    requesterAvatar: { type: String },
    targetUserId: { type: String, required: true, index: true },
    targetUserName: { type: String },
    targetUserAvatar: { type: String },
    platform: {
      type: String,
      enum: ['blinkit', 'zepto', 'zomato'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'completed'],
      default: 'pending',
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    mutedBy: { type: [String], default: [] },
    deletedBy: { type: [String], default: [] },
    message: { type: String, default: '' },
    cart: {
      type: [
        new Schema(
          {
            userId: { type: String, required: true },
            items: {
              type: [
                new Schema(
                  { id: { type: String, required: true }, name: String, qty: Number, price: Number },
                  { _id: false }
                ),
              ],
              default: [],
            },
            updatedAt: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    cartLocked: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, default: null },
    lastReadAtByUser: { type: Schema.Types.Mixed, default: {} },
    requestSeenByUser: { type: Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.mutedBy;
        delete ret.deletedBy;
        delete ret.lastReadAtByUser;
        delete ret.requestSeenByUser;
        return ret;
      },
    },
  }
);

export const PairRequestModel = mongoose.model<PairRequestDocument>('PairRequest', PairRequestSchema);
