import mongoose, { Schema } from 'mongoose';

/**
 * One order per pair request. Every field beyond the identity ones is optional/defaulted,
 * and nothing else in the app reads this collection, so old pairs and old documents are unaffected.
 */
const OrderSchema = new Schema(
  {
    pairRequestId: { type: String, required: true },
    participants: { type: [String], default: [] },
    hostUserId: { type: String, default: null },
    guestUserId: { type: String, default: null },
    hostProposal: { type: Schema.Types.Mixed, default: null },
    mode: { type: String, enum: ['WITH_APP', 'WITHOUT_APP', null], default: null },
    modeChoices: { type: Schema.Types.Mixed, default: {} },
    modeNote: { type: String, default: null },
    offer: { type: Schema.Types.Mixed, default: null },
    guaranteeStarted: { type: Boolean, default: false },
    status: { type: String, required: true, default: 'HOST_PENDING', index: true },
    items: { type: Schema.Types.Mixed, default: [] },
    itemsNote: { type: String, default: null },
    itemsRound: { type: Number, default: 0 },
    rejectReason: { type: String, default: null },
    quote: { type: Schema.Types.Mixed, default: null },
    payment: { type: Schema.Types.Mixed, default: null },
    deadlines: { type: Schema.Types.Mixed, default: {} },
    placedAt: { type: Date, default: null },
    hostReceivedAt: { type: Date, default: null },
    guestReceivedAt: { type: Date, default: null },
    dispute: { type: Schema.Types.Mixed, default: null },
    cancelReason: { type: String, default: null },
    chatRefs: { type: Schema.Types.Mixed, default: {} },
    log: { type: [Schema.Types.Mixed], default: [] },
    prompts: { type: [Schema.Types.Mixed], default: [] },
    version: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    minimize: false,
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

OrderSchema.index({ pairRequestId: 1 }, { unique: true });

export const OrderModel = mongoose.model('Order', OrderSchema);
