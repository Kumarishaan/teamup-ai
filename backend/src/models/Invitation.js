import mongoose from 'mongoose';
import { INVITATION_SOURCE, INVITATION_STATUS, INVITATION_TYPE } from './enums.js';

const invitationSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    /**
     * The student who would join the team (receiver for INVITATION, sender for
     * JOIN_REQUEST). Lets one unique index cover both request directions.
     */
    applicant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: Object.values(INVITATION_TYPE), required: true },
    message: { type: String, trim: true, maxlength: 1000, default: '' },
    proposedRole: { type: String, trim: true, maxlength: 60 },
    status: {
      type: String,
      enum: Object.values(INVITATION_STATUS),
      default: INVITATION_STATUS.PENDING,
    },
    source: { type: String, enum: INVITATION_SOURCE, default: 'DIRECT' },
    respondedAt: Date,
    isSynthetic: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// At most one PENDING invitation/join request per (team, student).
invitationSchema.index(
  { team: 1, applicant: 1 },
  { unique: true, partialFilterExpression: { status: INVITATION_STATUS.PENDING } },
);
invitationSchema.index({ receiver: 1, status: 1, createdAt: -1 });
invitationSchema.index({ sender: 1, status: 1, createdAt: -1 });
invitationSchema.index({ team: 1, status: 1 });

export const Invitation = mongoose.models.Invitation || mongoose.model('Invitation', invitationSchema);
