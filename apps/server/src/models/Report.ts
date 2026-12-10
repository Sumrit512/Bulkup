import mongoose, { Schema } from 'mongoose';

const ReportSchema = new Schema(
  {
    reporterId: { type: String, required: true, index: true },
    reportedUserId: { type: String, required: true },
    pairRequestId: { type: String, required: true },
    reason: { type: String, enum: ['spam', 'abusive', 'scam', 'other'], required: true },
    note: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
ReportSchema.index({ reporterId: 1, createdAt: -1 });

export const ReportModel = mongoose.model('Report', ReportSchema);
