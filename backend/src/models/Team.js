import mongoose from 'mongoose';
import { AVAILABILITY, COMMITMENT, LIFECYCLE, RECRUITMENT_STATUS, TEAM_TYPE } from './enums.js';

export const MIN_TEAM_SIZE = 2;
export const MAX_TEAM_SIZE = 10;

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, trim: true, maxlength: 60, default: 'Member' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
    type: { type: String, enum: TEAM_TYPE, required: true },
    /** Name of the hackathon or project the team is formed for. */
    eventName: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    leader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [memberSchema], default: [] },
    /**
     * Denormalised members.length, updated in the same atomic operation as
     * `members`, so capacity can be enforced with a single conditional update.
     */
    memberCount: { type: Number, default: 0, min: 0 },
    requiredSkills: { type: [String], default: [], validate: (v) => v.length <= 20 },
    requiredRoles: { type: [String], default: [], validate: (v) => v.length <= 10 },
    maxSize: { type: Number, required: true, min: MIN_TEAM_SIZE, max: MAX_TEAM_SIZE },
    availabilityRequirement: {
      status: { type: String, enum: AVAILABILITY, default: 'AVAILABLE' },
      commitment: { type: String, enum: COMMITMENT, default: 'FLEXIBLE' },
      note: { type: String, trim: true, maxlength: 200 },
    },
    deadline: { type: Date, required: true },
    externalLink: { type: String, trim: true, maxlength: 500 },
    recruitmentStatus: {
      type: String,
      enum: Object.values(RECRUITMENT_STATUS),
      default: RECRUITMENT_STATUS.OPEN,
    },
    lifecycleStatus: { type: String, enum: Object.values(LIFECYCLE), default: LIFECYCLE.RECRUITING },
    startedAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    isSynthetic: { type: Boolean, default: false },
  },
  { timestamps: true },
);

teamSchema.pre('validate', function syncCount(next) {
  this.memberCount = this.members.length;
  if (this.memberCount > this.maxSize) {
    this.invalidate('maxSize', 'Team size cannot be smaller than the current member count');
  }
  next();
});

teamSchema.index({ leader: 1, createdAt: -1 });
teamSchema.index({ 'members.user': 1 });
teamSchema.index({ recruitmentStatus: 1, lifecycleStatus: 1, createdAt: -1 });
teamSchema.index({ requiredSkills: 1 });
teamSchema.index({ type: 1 });
teamSchema.index({ name: 'text', eventName: 'text', description: 'text' }, { weights: { name: 5, eventName: 3 } });

export const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);
