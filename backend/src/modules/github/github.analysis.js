import { env } from '../../config/env.js';
import {
  DATA_SOURCE,
  GITHUB_VERIFICATION,
  GitHubAnalytics,
  NOTIFICATION_TYPE,
  SCAN_STATUS,
  User,
} from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { GitHubRateLimitError, githubRequest, mapWithConcurrency } from './github.client.js';
import {
  aggregateRepositories,
  detectFromLanguages,
  detectFromManifest,
  detectFromPaths,
  selectManifestPaths,
  summarizeEvidence,
} from './github.detect.js';

const MAX_REPO_PAGES = 10; // 1,000 repositories
const MAX_MANIFEST_BYTES = 200_000;

// Notification hook is injected to avoid a circular import with the notifications module.
let notify = async () => {};
export function setAnalysisNotifier(fn) {
  notify = fn;
}

async function listPublicRepos(username) {
  const repos = [];
  for (let page = 1; page <= MAX_REPO_PAGES; page += 1) {
    const { status, data } = await githubRequest(
      `/users/${encodeURIComponent(username)}/repos?type=owner&sort=pushed&per_page=100&page=${page}`,
    );
    if (status === 404) throw new ApiError(404, 'GITHUB_USER_NOT_FOUND', 'GitHub account not found');
    if (!Array.isArray(data)) break;
    repos.push(...data);
    if (data.length < 100) return { repos, truncated: false };
  }
  return { repos, truncated: true };
}

async function fetchManifest(fullName, path, ref) {
  const { status, data } = await githubRequest(
    `/repos/${fullName}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
  );
  if (status !== 200 || !data || data.type !== 'file' || data.size > MAX_MANIFEST_BYTES) return null;
  if (data.encoding !== 'base64' || typeof data.content !== 'string') return null;
  return Buffer.from(data.content, 'base64').toString('utf8');
}

/** Analyze one repository. Never throws for repo-level problems (records analysisError). */
function repoBase(repo) {
  return {
    repoId: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    url: repo.html_url,
    isFork: Boolean(repo.fork),
    isArchived: Boolean(repo.archived),
    isEmpty: repo.size === 0,
    pushedAt: repo.pushed_at ? new Date(repo.pushed_at) : undefined,
    languages: [],
    technologies: [],
    evidence: [],
  };
}

export async function analyzeRepository(repo) {
  const base = repoBase(repo);
  if (base.isFork || base.isEmpty) return { ...base, eligible: false };

  const evidence = [];
  const notes = [];
  try {
    const langs = await githubRequest(`/repos/${repo.full_name}/languages`);
    if (langs.status === 200 && langs.data && typeof langs.data === 'object') {
      base.languages = Object.keys(langs.data);
      evidence.push(...detectFromLanguages(langs.data));
    }

    const branch = repo.default_branch || 'main';
    const tree = await githubRequest(`/repos/${repo.full_name}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
    if (tree.status === 409) {
      // Git reports an empty repository (no commits) — not an eligible project.
      return { ...base, isEmpty: true, eligible: false };
    }
    if (tree.status === 200 && Array.isArray(tree.data?.tree)) {
      if (tree.data.truncated) notes.push('file tree truncated by GitHub');
      const paths = tree.data.tree.filter((e) => e.type === 'blob').map((e) => e.path);
      evidence.push(...detectFromPaths(paths));
      for (const path of selectManifestPaths(paths)) {
        const content = await fetchManifest(repo.full_name, path, branch);
        if (content) evidence.push(...detectFromManifest(path, content));
      }
    } else if (tree.status === 404) {
      notes.push('file tree unavailable');
    }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) throw err;
    notes.push(`analysis error: ${err.message}`.slice(0, 200));
  }

  const summary = summarizeEvidence(evidence);
  return {
    ...base,
    eligible: true,
    technologies: summary.technologies,
    evidence: summary.evidence,
    analysisError: notes.length ? notes.join('; ') : undefined,
  };
}

/**
 * Full scan for one verified user. Results are cached in GitHubAnalytics; AI
 * requests and ranking read this cache instead of calling GitHub.
 */
export async function analyzeUser(userId) {
  const user = await User.findById(userId).lean();
  if (!user || user.github?.verificationStatus !== GITHUB_VERIFICATION.VERIFIED || !user.github.username) {
    throw ApiError.badRequest('GitHub account is not verified');
  }

  const startedAt = new Date();
  await GitHubAnalytics.updateOne(
    { user: userId },
    {
      $set: {
        githubAccountId: user.github.accountId,
        githubUsername: user.github.username,
        scanStatus: SCAN_STATUS.RUNNING,
        scanProgress: { processed: 0, total: 0 },
        lastScanStartedAt: startedAt,
        dataSource: DATA_SOURCE.GITHUB_API,
        scanNotes: [],
      },
    },
    { upsert: true },
  );

  const notes = [];
  let listing;
  try {
    listing = await listPublicRepos(user.github.username);
  } catch (err) {
    const rateLimited = err instanceof GitHubRateLimitError;
    await GitHubAnalytics.updateOne(
      { user: userId },
      {
        $set: {
          scanStatus: SCAN_STATUS.FAILED,
          scanNotes: [rateLimited ? 'GitHub rate limit reached before repositories could be listed' : `Repository listing failed: ${err.message}`.slice(0, 300)],
          rateLimitResetAt: rateLimited ? err.resetAt : undefined,
        },
      },
    );
    await notify(userId, SCAN_STATUS.FAILED);
    return GitHubAnalytics.findOne({ user: userId }).lean();
  }

  if (listing.truncated) notes.push(`Only the ${listing.repos.length} most recently pushed repositories were listed`);

  const ordered = [...listing.repos].sort(
    (a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) || a.id - b.id,
  );
  const toAnalyze = ordered.filter((r) => !r.fork && r.size !== 0).slice(0, env.github.maxReposToAnalyze);
  const analyzeIds = new Set(toAnalyze.map((r) => r.id));
  if (ordered.filter((r) => !r.fork && r.size !== 0).length > toAnalyze.length) {
    notes.push(`Analysis limited to the ${toAnalyze.length} most recently pushed eligible repositories`);
  }

  await GitHubAnalytics.updateOne({ user: userId }, { $set: { 'scanProgress.total': toAnalyze.length } });

  let processed = 0;
  let rateLimit = null;
  const analyzed = await mapWithConcurrency(ordered, env.github.concurrency, async (repo) => {
    if (rateLimit) return null;
    if (!repo.fork && repo.size !== 0 && !analyzeIds.has(repo.id)) {
      return { ...repoBase(repo), eligible: true, analysisError: 'not analyzed (repository limit)' };
    }
    try {
      const result = await analyzeRepository(repo);
      if (analyzeIds.has(repo.id)) {
        processed += 1;
        if (processed % 5 === 0) {
          await GitHubAnalytics.updateOne({ user: userId }, { $set: { 'scanProgress.processed': processed } });
        }
      }
      return result;
    } catch (err) {
      if (err instanceof GitHubRateLimitError) rateLimit = err;
      return null;
    }
  });

  // Repositories skipped because of a rate limit stay listed (eligible, flagged) so counts are honest.
  const repositories = analyzed.map(
    (result, i) =>
      result ?? {
        ...repoBase(ordered[i]),
        eligible: !ordered[i].fork && ordered[i].size !== 0,
        analysisError: 'not analyzed (rate limit)',
      },
  );
  if (rateLimit) notes.push('GitHub rate limit reached — some repositories were not analyzed');
  const repoErrors = repositories.filter((r) => r.analysisError).length;
  if (repoErrors) notes.push(`${repoErrors} repositories could only be partially analyzed`);

  const aggregate = aggregateRepositories(repositories);
  const complete = !rateLimit && !listing.truncated && repoErrors === 0;
  await GitHubAnalytics.updateOne(
    { user: userId },
    {
      $set: {
        ...aggregate,
        // Counts reflect the full public listing even when a rate limit cut analysis short.
        totalPublicRepos: listing.repos.length,
        analyzedRepoCount: repositories.filter((r) => r.eligible && !r.analysisError).length,
        repositories,
        scanStatus: complete ? SCAN_STATUS.COMPLETE : SCAN_STATUS.PARTIAL,
        scanProgress: { processed, total: toAnalyze.length },
        scanNotes: notes.slice(0, 10),
        lastSyncedAt: new Date(),
        rateLimitResetAt: rateLimit?.resetAt,
      },
    },
  );
  await notify(userId, complete ? SCAN_STATUS.COMPLETE : SCAN_STATUS.PARTIAL);
  return GitHubAnalytics.findOne({ user: userId }).lean();
}

// ─── In-process job queue ────────────────────────────────────────────────
// Adequate for a single API instance; a hosted queue (Cloud Tasks / BullMQ)
// is the documented scale-out path.
const queue = [];
const queued = new Set();
let running = 0;
const QUEUE_CONCURRENCY = 2;

function pump() {
  while (running < QUEUE_CONCURRENCY && queue.length) {
    const userId = queue.shift();
    running += 1;
    analyzeUser(userId)
      .catch((err) => {
        if (!env.isTest) console.error(`[github] analysis failed for ${userId}:`, err.message);
        return GitHubAnalytics.updateOne(
          { user: userId },
          { $set: { scanStatus: SCAN_STATUS.FAILED, scanNotes: [String(err.message).slice(0, 300)] } },
        ).catch(() => {});
      })
      .finally(() => {
        running -= 1;
        queued.delete(userId);
        pump();
      });
  }
}

/** Queue an asynchronous scan (deduplicated per user). */
export async function enqueueAnalysis(userId) {
  const key = String(userId);
  if (queued.has(key)) return false;
  queued.add(key);
  await GitHubAnalytics.updateOne(
    { user: key },
    { $set: { scanStatus: SCAN_STATUS.QUEUED }, $setOnInsert: { dataSource: DATA_SOURCE.GITHUB_API } },
    { upsert: true },
  );
  queue.push(key);
  if (!env.isTest || process.env.TEST_RUN_QUEUE) setImmediate(pump);
  return true;
}

/** Rate-limited manual refresh (atomic cooldown check). */
export async function requestManualRefresh(userId) {
  const cooldownMs = env.github.manualRefreshCooldownMinutes * 60_000;
  const now = new Date();
  const updated = await GitHubAnalytics.findOneAndUpdate(
    {
      user: userId,
      scanStatus: { $nin: [SCAN_STATUS.RUNNING, SCAN_STATUS.QUEUED] },
      $or: [{ lastManualRefreshAt: null }, { lastManualRefreshAt: { $lte: new Date(now - cooldownMs) } }],
    },
    { $set: { lastManualRefreshAt: now } },
    { new: true },
  );
  if (!updated) {
    const current = await GitHubAnalytics.findOne({ user: userId }).lean();
    if (!current) throw ApiError.notFound('No GitHub analytics yet');
    if ([SCAN_STATUS.RUNNING, SCAN_STATUS.QUEUED].includes(current.scanStatus)) {
      throw ApiError.conflict('A scan is already in progress');
    }
    const retryAt = new Date(new Date(current.lastManualRefreshAt).getTime() + cooldownMs);
    throw new ApiError(429, 'RATE_LIMITED', `You can refresh again after ${retryAt.toISOString()}`, { retryAt });
  }
  queued.delete(String(userId));
  await enqueueAnalysis(userId);
  return GitHubAnalytics.findOne({ user: userId }).lean();
}

export const SCAN_NOTIFICATION_TYPE = NOTIFICATION_TYPE.GITHUB_SCAN_FINISHED;
