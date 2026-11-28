import mongoose from 'mongoose';
import { PLATFORMS } from './enums.js';

const deviceTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    /** FCM registration token (not a credential of the user; still never returned to other users). */
    token: { type: String, required: true, maxlength: 4096 },
    platform: { type: String, enum: PLATFORMS, required: true },
    /** Login session that registered the token — revoked together on logout. */
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session' },
    lastActiveAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

deviceTokenSchema.index({ token: 1 }, { unique: true });
deviceTokenSchema.index({ user: 1 });
deviceTokenSchema.index({ session: 1 });

export const DeviceToken = mongoose.models.DeviceToken || mongoose.model('DeviceToken', deviceTokenSchema);
