import mongoose, { Schema } from 'mongoose';

const RatingSchema = new Schema(
  {
    pairRequestId: { type: String, required: true },
    raterId: { type: String, required: true },
    ratedUserId: { type: String, required: true, index: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', maxlength: 140 },
    /** Quick tags picked in the order rating popup. Optional: older ratings have none. */
    tags: { type: [String], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
// one rating per person per pool
RatingSchema.index({ pairRequestId: 1, raterId: 1 }, { unique: true });

export const RatingModel = mongoose.model('Rating', RatingSchema);
