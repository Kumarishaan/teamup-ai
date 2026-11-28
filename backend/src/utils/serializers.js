import { GITHUB_VERIFICATION } from '../models/enums.js';
import { technologyLabel } from './technologies.js';

const id = (v) => (v == null ? null : String(v._id ?? v));

/** The signed-in user's own account (includes email; never sent to other users). */
export function serializeSelf(user, profile) {
  return {
    id: id(user),
    email: user.email,
    status: user.status,
    isSynthetic: Boolean(user.isSynthetic),
    createdAt: user.createdAt,
    github: {
      submittedUrl: user.github?.submittedUrl,
      submittedUsername: user.github?.submittedUsername,
      username: user.github?.username ?? null,
      profileUrl: user.github?.profileUrl ?? null,
      avatarUrl: user.github?.avatarUrl ?? null,
      verificationStatus: user.github?.verificationStatus,
      verifiedAt: user.github?.verifiedAt ?? null,
      lastVerificationError: user.github?.lastVerificationError ?? null,
      lastAttemptUsername: user.github?.lastAttemptUsername ?? null,
    },
    profile: profile ? serializeProfile(profile, user) : null,
    flags: {
      githubVerified: user.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED,
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
    },
  };
}

export function serializeProfile(profile, user) {
  return {
    fullName: profile.fullName,
    profileImage: profile.profileImage || user?.github?.avatarUrl || null,
    college: profile.college,
    bio: profile.bio,
    skills: profile.skills ?? [],
    interests: profile.interests ?? [],
    availability: profile.availability ?? {},
    portfolioLinks: profile.portfolioLinks ?? [],
    onboardingCompleted: Boolean(profile.onboardingCompleted),
    completedProjectsCount: profile.completedProjectsCount ?? 0,
  };
}

/** Public view of another student — no email, tokens or account internals. */
export function serializePublicStudent(user, profile, analytics) {
  const verified = user?.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED;
  return {
    id: id(user),
    fullName: profile?.fullName ?? 'Unknown student',
    profileImage: profile?.profileImage || user?.github?.avatarUrl || null,
    college: profile?.college ?? null,
    bio: profile?.bio ?? '',
    skills: profile?.skills ?? [],
    interests: profile?.interests ?? [],
    availability: profile?.availability ?? {},
    portfolioLinks: profile?.portfolioLinks ?? [],
    completedProjectsCount: profile?.completedProjectsCount ?? 0,
    isSynthetic: Boolean(user?.isSynthetic),
    github: {
      verified,
      username: verified ? user.github.username : null,
      profileUrl: verified ? user.github.profileUrl : null,
    },
    githubSummary: analytics ? summarizeAnalytics(analytics) : null,
  };
}

export function summarizeAnalytics(a) {
  return {
    scanStatus: a.scanStatus,
    dataSource: a.dataSource,
    lastSyncedAt: a.lastSyncedAt ?? null,
    totalPublicRepos: a.totalPublicRepos ?? 0,
    eligibleRepoCount: a.eligibleRepoCount ?? 0,
    technologies: (a.technologyCounts ?? [])
      .filter((t) => t.count > 0)
      .sort((x, y) => y.count - x.count || x.technology.localeCompare(y.technology))
      .map((t) => ({ technology: t.technology, label: technologyLabel(t.technology), count: t.count })),
  };
}

export function serializeMiniUser(user, profile) {
  return {
    id: id(user),
    fullName: profile?.fullName ?? 'Unknown student',
    profileImage: profile?.profileImage || user?.github?.avatarUrl || null,
    githubVerified: user?.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED,
    githubUsername: user?.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED ? user.github.username : null,
  };
}

/** Shape analytics for API consumers (full repository evidence included). */
export function serializeAnalytics(a) {
  if (!a) return null;
  return {
    scanStatus: a.scanStatus,
    scanProgress: a.scanProgress,
    scanNotes: a.scanNotes ?? [],
    dataSource: a.dataSource,
    lastSyncedAt: a.lastSyncedAt ?? null,
    lastScanStartedAt: a.lastScanStartedAt ?? null,
    lastManualRefreshAt: a.lastManualRefreshAt ?? null,
    rateLimitResetAt: a.rateLimitResetAt ?? null,
    githubUsername: a.githubUsername,
    totalPublicRepos: a.totalPublicRepos ?? 0,
    eligibleRepoCount: a.eligibleRepoCount ?? 0,
    analyzedRepoCount: a.analyzedRepoCount ?? 0,
    forkCount: a.forkCount ?? 0,
    emptyRepoCount: a.emptyRepoCount ?? 0,
    archivedRepoCount: a.archivedRepoCount ?? 0,
    technologyCounts: (a.technologyCounts ?? []).map((t) => ({ ...t, label: technologyLabel(t.technology) })),
    repositories: (a.repositories ?? []).map((r) => ({
      name: r.name,
      url: r.url,
      isFork: r.isFork,
      isArchived: r.isArchived,
      isEmpty: r.isEmpty,
      eligible: r.eligible,
      languages: r.languages,
      technologies: r.technologies,
      evidence: r.evidence,
      analysisError: r.analysisError ?? null,
      pushedAt: r.pushedAt ?? null,
    })),
  };
}
