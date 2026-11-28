import mongoose from 'mongoose';
import { COMPLETION_STATUS, CONFIRMATION_DECISION } from './enums.js';

const snapshotMemberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fullName: String,
    role: String,
    isLeader: { type: Boolean, default: false },
  },
  { _id: false },
);

const confirmationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    decision: { type: String, enum: Object.values(CONFIRMATION_DECISION), required: true },
    comment: { type: String, trim: true, maxlength: 500 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const auditSchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    attempt: Number,
    note: { type: String, maxlength: 500 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

/**
 * One record per team (unique). A disputed submission can be resubmitted,
 * which increments `attempt`, resets confirmations and appends to auditLog.
 * Credit is awarded exactly once, when status first becomes COMPLETED.
 */
const projectCompletionSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    teamName: String,
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    /** Immutable once set for an attempt; members who join later are not included. */
    memberSnapshot: { type: [snapshotMemberSchema], required: true },
    repositoryUrl: { type: String, required: true, trim: true, maxlength: 300 },
    demoUrl: { type: String, trim: true, maxlength: 300 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    confirmations: { type: [confirmationSchema], default: [] },
    status: { type: String, enum: Object.values(COMPLETION_STATUS), default: COMPLETION_STATUS.PENDING },
    attempt: { type: Number, default: 1 },
    /** Users who received one completion credit for this team (set once, on completion). */
    creditedUsers: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] },
    auditLog: { type: [auditSchema], default: [] },
    submittedAt: { type: Date, default: Date.now },
    completedAt: Date,
    isSynthetic: { type: Boolean, default: false },
  },
  { timestamps: true },
);

projectCompletionSchema.index({ team: 1 }, { unique: true });
projectCompletionSchema.index({ 'memberSnapshot.user': 1, status: 1 });
projectCompletionSchema.index({ creditedUsers: 1, status: 1 });

export const ProjectCompletion =
  mongoose.models.ProjectCompletion || mongoose.model('ProjectCompletion', projectCompletionSchema);
