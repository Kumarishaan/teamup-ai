import mongoose from 'mongoose';

/**
 * QR / invite-code token for a team. Possessing it only lets a verified user
 * *request* to join — the leader still approves — so it carries no credentials.
 * Only the SHA-256 hash is used for lookup; the raw code is kept (select:false)
 * so the leader can re-display the QR until it is regenerated or revoked.
 */
const joinTokenSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    tokenHash: { type: String, required: true },
    code: { type: String, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    useCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

joinTokenSchema.index({ tokenHash: 1 }, { unique: true });
joinTokenSchema.index({ team: 1, revokedAt: 1 });

export const JoinToken = mongoose.models.JoinToken || mongoose.model('JoinToken', joinTokenSchema);
