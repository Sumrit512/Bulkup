import mongoose, { Schema, Document } from 'mongoose';
import { Ping } from '@bulkup/shared';

export interface PingDocument extends Document, Omit<Ping, 'id'> {}

const PingSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    userAvatar: { type: String },
    platform: {
      type: String,
      enum: ['blinkit', 'zepto', 'zomato'],
      required: true,
      index: true,
    },
    cartShortageAmount: { type: Number, default: 0 },
    currentCartAmount: { type: Number, default: 0 },
    note: { type: String, default: '' },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    addressName: { type: String, default: '' },
    searchRadiusMeters: { type: Number, required: true, min: 10, max: 1000 },
    matchMode: {
      type: String,
      enum: ['manual', 'auto'],
      default: 'manual',
    },
    status: {
      type: String,
      enum: ['active', 'paired', 'expired', 'cancelled'],
      default: 'active',
      index: true,
    },
    isDemo: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
    /** Optional (old pings have none): end of the search window, see RequestExpiryService. */
    searchExpiresAt: { type: Date, default: null },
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

// Crucial: 2dsphere index enables fast free-tier MongoDB geospatial queries down to 10 meters!
PingSchema.index({ location: '2dsphere' });
// Automatically purge expired pings 7 days after expiration so Atlas free-tier storage stays lean
PingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 604800 });

export const PingModel = mongoose.model<PingDocument>('Ping', PingSchema);
