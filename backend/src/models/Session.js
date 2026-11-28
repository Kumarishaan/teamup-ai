import mongoose from 'mongoose';

/**
 * Server-side session record backing each JWT (jti). Lets logout revoke a
 * single device's token immediately, which a bare stateless JWT cannot do.
 */
const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    jti: { type: String, required: true },
    platform: { type: String, enum: ['web', 'native'], default: 'web' },
    userAgent: { type: String, maxlength: 300 },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    lastSeenAt: Date,
  },
  { timestamps: true },
);

sessionSchema.index({ jti: 1 }, { unique: true });
sessionSchema.index({ user: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL cleanup

export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);
