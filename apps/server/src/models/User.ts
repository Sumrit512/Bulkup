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
