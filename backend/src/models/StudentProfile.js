import mongoose from 'mongoose';
import { AVAILABILITY, COMMITMENT } from './enums.js';

const linkSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 40, required: true },
    url: { type: String, trim: true, maxlength: 300, required: true },
  },
  { _id: false },
);

const studentProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    profileImage: { type: String, trim: true, maxlength: 500 },
    college: { type: String, required: true, trim: true, maxlength: 120 },
    bio: { type: String, trim: true, maxlength: 600, default: '' },
    /** Self-declared skills — displayed separately from verified GitHub evidence, never scored. */
    skills: { type: [String], default: [], validate: (v) => v.length <= 30 },
    interests: { type: [String], default: [], validate: (v) => v.length <= 20 },
    availability: {
      status: { type: String, enum: AVAILABILITY, default: 'AVAILABLE' },
      commitment: { type: String, enum: COMMITMENT, default: 'FLEXIBLE' },
      hoursPerWeek: { type: Number, min: 0, max: 80 },
    },
    portfolioLinks: { type: [linkSchema], default: [], validate: (v) => v.length <= 6 },
    onboardingCompleted: { type: Boolean, default: false },
    /**
     * Server-maintained cache of peer-confirmed completed projects. Source of
     * truth is ProjectCompletion.creditedUsers; recomputed by completion service.
     * Not writable through any profile endpoint.
     */
    completedProjectsCount: { type: Number, default: 0, min: 0 },
    isSynthetic: { type: Boolean, default: false },
  },
  { timestamps: true },
);

studentProfileSchema.index({ user: 1 }, { unique: true });
studentProfileSchema.index({ fullName: 1 });
studentProfileSchema.index({ college: 1 });
studentProfileSchema.index({ skills: 1 });
studentProfileSchema.index({ interests: 1 });
studentProfileSchema.index({ 'availability.status': 1 });

export const StudentProfile =
  mongoose.models.StudentProfile || mongoose.model('StudentProfile', studentProfileSchema);
