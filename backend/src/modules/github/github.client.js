import { env } from '../../config/env.js';

/** Thrown when GitHub's API rate limit is exhausted; carries the reset time. */
export class GitHubRateLimitError extends Error {
  constructor(resetAt) {
    super('GitHub API rate limit reached');
    this.name = 'GitHubRateLimitError';
    this.resetAt = resetAt;
  }
}

export class GitHubApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

// Injectable for tests (fixtures) — production uses the global fetch.
let fetchImpl = (...args) => globalThis.fetch(...args);
export function setGitHubFetch(fn) {
  fetchImpl = fn ?? ((...args) => globalThis.fetch(...args));
}
export function getGitHubFetch() {
  return fetchImpl;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET/POST against GitHub with timeout, bounded retries (network + 5xx) and
 * rate-limit detection. Returns { status, data, headers } for 2xx/404/409;
 * throws for other failures.
 */
export async function githubRequest(pathOrUrl, { method = 'GET', token, body, accept, retries = 2 } = {}) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${env.github.apiBaseUrl}${pathOrUrl}`;
  const headers = {
    Accept: accept || 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'TeamUp-AI',
  };
  const authToken = token ?? env.github.apiToken;
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (body) headers['Content-Type'] = 'application/json';

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetchImpl(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(env.github.requestTimeoutMs),
      });
      const remaining = res.headers.get('x-ratelimit-remaining');
      if ((res.status === 403 || res.status === 429) && (remaining === '0' || res.headers.get('retry-after'))) {
        const reset = Number(res.headers.get('x-ratelimit-reset'));
        throw new GitHubRateLimitError(reset ? new Date(reset * 1000) : new Date(Date.now() + 60_000));
      }
      if (res.status >= 500) throw new GitHubApiError(res.status, `GitHub returned ${res.status}`);

      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (res.ok || res.status === 404 || res.status === 409) return { status: res.status, data, headers: res.headers };
      throw new GitHubApiError(res.status, data?.message || `GitHub returned ${res.status}`);
    } catch (err) {
      lastError = err;
      const retryable = !(err instanceof GitHubRateLimitError) && !(err instanceof GitHubApiError && err.status < 500);
      if (!retryable || attempt === retries) break;
      await sleep(300 * 2 ** attempt);
    }
  }
  throw lastError;
}

/** Run `fn` over items with at most `limit` in flight. Results keep input order. */
export async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}
