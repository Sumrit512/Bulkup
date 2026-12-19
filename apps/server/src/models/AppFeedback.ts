import mongoose, { Schema } from 'mongoose';

/** A person's rating of the app itself, asked after a completed order. At most one per (user, order). */
const AppFeedbackSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    orderId: { type: String, required: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', maxlength: 300 },
    appVersion: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
AppFeedbackSchema.index({ userId: 1, orderId: 1 }, { unique: true });

export const AppFeedbackModel = mongoose.model('AppFeedback', AppFeedbackSchema);
