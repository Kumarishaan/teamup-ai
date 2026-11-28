import mongoose from 'mongoose';
import { NOTIFICATION_TYPE } from './enums.js';

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: Object.values(NOTIFICATION_TYPE), required: true },
    title: { type: String, required: true, maxlength: 120 },
    message: { type: String, required: true, maxlength: 500 },
    /** Team | Invitation | ProjectCompletion | GitHubAnalytics */
    entityType: String,
    entityId: mongoose.Schema.Types.ObjectId,
    /** In-app route opened when the notification (or push) is tapped. */
    link: { type: String, maxlength: 200 },
    isRead: { type: Boolean, default: false },
    readAt: Date,
    /** Idempotency key — prevents duplicate notifications for the same event. */
    dedupeKey: { type: String, maxlength: 200 },
    pushStatus: { type: String, enum: ['NOT_ATTEMPTED', 'SENT', 'NO_DEVICES', 'FAILED', 'DISABLED'], default: 'NOT_ATTEMPTED' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);

export const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
