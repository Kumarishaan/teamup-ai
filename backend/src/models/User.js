import mongoose from 'mongoose';
import { ACCOUNT_STATUS, GITHUB_VERIFICATION } from './enums.js';

const githubSchema = new mongoose.Schema(
  {
    /** URL the user typed at registration — a claim, NOT proof of ownership. */
    submittedUrl: { type: String, required: true, trim: true, maxlength: 200 },
    submittedUsername: { type: String, required: true, lowercase: true, trim: true, maxlength: 39 },
    /** Fields below are written ONLY by the OAuth callback (never by user input). */
    accountId: { type: Number },
    username: { type: String, trim: true },
    profileUrl: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    verificationStatus: {
      type: String,
      enum: Object.values(GITHUB_VERIFICATION),
      default: GITHUB_VERIFICATION.PENDING,
    },
    verifiedAt: Date,
    lastVerificationError: { type: String, maxlength: 300 },
    /** GitHub login seen during a failed (mismatch) attempt, shown to the user. */
    lastAttemptUsername: String,
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    passwordHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: Object.values(ACCOUNT_STATUS),
      default: ACCOUNT_STATUS.PENDING_VERIFICATION,
    },
    github: { type: githubSchema, required: true },
    /** Fictional development/demo account (seed data). Never mixed with real users silently. */
    isSynthetic: { type: Boolean, default: false },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });
// One GitHub account can be linked to at most one platform user.
userSchema.index(
  { 'github.accountId': 1 },
  { unique: true, partialFilterExpression: { 'github.accountId': { $type: 'number' } } },
);
userSchema.index({ 'github.username': 1 });
userSchema.index({ 'github.verificationStatus': 1 });

userSchema.virtual('isGithubVerified').get(function isGithubVerified() {
  return this.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED;
});

export const User = mongoose.models.User || mongoose.model('User', userSchema);
