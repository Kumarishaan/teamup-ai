// GitHub username rules: 1–39 chars, alphanumeric or single hyphens, no leading/trailing hyphen.
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

// First path segments on github.com that are not user profiles.
const RESERVED = new Set([
  'about', 'apps', 'blog', 'collections', 'contact', 'enterprise', 'events', 'explore', 'features',
  'issues', 'join', 'login', 'logout', 'marketplace', 'new', 'notifications', 'orgs', 'organizations',
  'pricing', 'pulls', 'search', 'security', 'settings', 'site', 'sponsors', 'team', 'topics', 'trending',
]);

/**
 * Parse a GitHub profile URL and return the lowercase username, or null.
 * Accepts: https://github.com/user, github.com/user/, http://www.github.com/user
 * Rejects repository URLs, other hosts, credentials in the URL, query tricks.
 */
export function parseGitHubProfileUrl(input) {
  if (typeof input !== 'string') return null;
  let raw = input.trim();
  if (!raw || raw.length > 200) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;

  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;
  if (url.username || url.password || url.port) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length !== 1) return null;
  const username = decodeURIComponent(segments[0]);
  if (!USERNAME_RE.test(username) || RESERVED.has(username.toLowerCase())) return null;
  return username.toLowerCase();
}

export function canonicalGitHubUrl(username) {
  return `https://github.com/${username}`;
}
