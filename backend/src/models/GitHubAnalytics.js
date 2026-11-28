import mongoose from 'mongoose';
import { DATA_SOURCE, SCAN_STATUS } from './enums.js';
import { TECHNOLOGY_KEYS } from '../utils/technologies.js';

const evidenceSchema = new mongoose.Schema(
  {
    technology: { type: String, enum: TECHNOLOGY_KEYS, required: true },
    /** LANGUAGES_API | MANIFEST | CONFIG_FILE */
    source: { type: String, required: true },
    file: String,
    detail: { type: String, maxlength: 200 },
  },
  { _id: false },
);

const repoSchema = new mongoose.Schema(
  {
    repoId: Number,
    name: String,
    fullName: String,
    url: String,
    isFork: Boolean,
    isArchived: Boolean,
    isEmpty: Boolean,
    /** Eligible = not a fork and not empty (archived repos are eligible but tracked). */
    eligible: Boolean,
    languages: [String],
    technologies: [{ type: String, enum: TECHNOLOGY_KEYS }],
    evidence: [evidenceSchema],
    /** Non-null when this repo could not be fully analyzed. */
    analysisError: String,
    pushedAt: Date,
  },
  { _id: false },
);

const techCountSchema = new mongoose.Schema(
  {
    technology: { type: String, enum: TECHNOLOGY_KEYS, required: true },
    count: { type: Number, required: true, min: 0 },
    repositories: [{ _id: false, name: String, url: String }],
  },
  { _id: false },
);

const gitHubAnalyticsSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    githubAccountId: Number,
    githubUsername: String,
    totalPublicRepos: { type: Number, default: 0 },
    eligibleRepoCount: { type: Number, default: 0 },
    forkCount: { type: Number, default: 0 },
    emptyRepoCount: { type: Number, default: 0 },
    archivedRepoCount: { type: Number, default: 0 },
    analyzedRepoCount: { type: Number, default: 0 },
    /** Canonical keys of every detected technology (indexed for search). */
    technologies: [{ type: String, enum: TECHNOLOGY_KEYS }],
    technologyCounts: [techCountSchema],
    repositories: [repoSchema],
    scanStatus: { type: String, enum: Object.values(SCAN_STATUS), default: SCAN_STATUS.NEVER },
    scanProgress: { processed: { type: Number, default: 0 }, total: { type: Number, default: 0 } },
    scanNotes: [{ type: String, maxlength: 300 }],
    lastScanStartedAt: Date,
    lastSyncedAt: Date,
    lastManualRefreshAt: Date,
    rateLimitResetAt: Date,
    /** SYNTHETIC rows come from the seed script and are labelled as such in the UI. */
    dataSource: { type: String, enum: Object.values(DATA_SOURCE), default: DATA_SOURCE.GITHUB_API },
  },
  { timestamps: true },
);

gitHubAnalyticsSchema.index({ user: 1 }, { unique: true });
gitHubAnalyticsSchema.index({ technologies: 1 });

export const GitHubAnalytics =
  mongoose.models.GitHubAnalytics || mongoose.model('GitHubAnalytics', gitHubAnalyticsSchema);
