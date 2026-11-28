import mongoose from 'mongoose';

/** Single-use GitHub OAuth state (CSRF protection) + PKCE verifier, expires after 10 minutes. */
const oauthStateSchema = new mongoose.Schema({
  stateHash: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  codeVerifier: { type: String, required: true, select: false },
  platform: { type: String, enum: ['web', 'native'], default: 'web' },
  usedAt: Date,
  expiresAt: { type: Date, required: true },
});

oauthStateSchema.index({ stateHash: 1 }, { unique: true });
oauthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OAuthState = mongoose.models.OAuthState || mongoose.model('OAuthState', oauthStateSchema);
