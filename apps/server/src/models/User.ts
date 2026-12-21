import mongoose, { Schema, Document } from 'mongoose';
import { UserProfile } from '@bulkup/shared';

export interface UserDocument extends Document, Omit<UserProfile, 'id'> {}

const UserSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true, trim: true },
    name: { type: String, default: '', trim: true },
    avatar: { type: String, default: '' },
    upiId: { type: String, default: '', trim: true },
    building: { type: String, default: '', trim: true },
    lastSeenAt: { type: Date, default: null },
    blockedUserIds: { type: [String], default: [] },
    readReceipts: { type: Boolean, default: true },
    pushTokens: { type: [String], default: [] },
    // Profile counters (see ProfileStatsService). All optional: a user without them is computed on first read or by the backfill.
    completedOrders: { type: Number },
    completedAsHost: { type: Number },
    completedAsGuest: { type: Number },
    ratingAvg: { type: Number },
    ratingCount: { type: Number },
    ratingBreakdown: { type: Schema.Types.Mixed },
    ratingTags: { type: Schema.Types.Mixed },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.pushTokens;
        return ret;
      },
    },
  }
);

export const UserModel = mongoose.model<UserDocument>('User', UserSchema);
