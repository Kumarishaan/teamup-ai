import crypto from 'node:crypto';
import { env, integrations } from '../../config/env.js';
import { ACCOUNT_STATUS, GITHUB_VERIFICATION, OAuthState, User } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { getGitHubFetch, githubRequest } from './github.client.js';
import { enqueueAnalysis } from './github.analysis.js';

const STATE_TTL_MS = 10 * 60 * 1000;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest();
const b64url = (buf) => buf.toString('base64url');

/**
 * Begin OAuth. No scopes are requested: an empty scope grants read-only access
 * to public profile information, which is all ownership verification needs.
 */
export async function startOAuth(user, platform = 'web') {
  if (!integrations.githubOAuthConfigured()) {
    throw new ApiError(503, 'GITHUB_OAUTH_NOT_CONFIGURED', 'GitHub OAuth is not configured on the server');
  }
  if (user.github?.verificationStatus === GITHUB_VERIFICATION.VERIFIED) {
    throw ApiError.conflict('Your GitHub account is already verified');
  }

  const state = b64url(crypto.randomBytes(32));
  const codeVerifier = b64url(crypto.randomBytes(48));
  await OAuthState.create({
    stateHash: b64url(sha256(state)),
    user: user._id,
    codeVerifier,
    platform,
    expiresAt: new Date(Date.now() + STATE_TTL_MS),
  });

  const params = new URLSearchParams({
    client_id: env.github.clientId,
    redirect_uri: env.github.callbackUrl,
    state,
    allow_signup: 'false',
    code_challenge: b64url(sha256(codeVerifier)),
    code_challenge_method: 'S256',
  });
  return { authorizeUrl: `https://github.com/login/oauth/authorize?${params}` };
}

async function exchangeCode(code, codeVerifier) {
  const res = await getGitHubFetch()('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'TeamUp-AI' },
    body: JSON.stringify({
      client_id: env.github.clientId,
      client_secret: env.github.clientSecret,
      code,
      redirect_uri: env.github.callbackUrl,
      code_verifier: codeVerifier,
    }),
    signal: AbortSignal.timeout(env.github.requestTimeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(data.error_description || 'Token exchange failed');
  return data.access_token;
}

/** Best effort: revoke the short-lived token immediately — it is never stored. */
async function revokeToken(accessToken) {
  try {
    const basic = Buffer.from(`${env.github.clientId}:${env.github.clientSecret}`).toString('base64');
    await getGitHubFetch()(`https://api.github.com/applications/${env.github.clientId}/token`, {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'TeamUp-AI',
      },
      body: JSON.stringify({ access_token: accessToken }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* ignore */
  }
}

/**
 * Handle GitHub's redirect. Returns { result, platform } where result is one of
 * verified | mismatch | already_linked | invalid_state | denied | error.
 * The OAuth access token never leaves this function.
 */
export async function handleCallback({ code, state, error }) {
  if (!state || typeof state !== 'string' || state.length > 200) return { result: 'invalid_state', platform: 'web' };

  // Atomically consume the state (single use, unexpired).
  const record = await OAuthState.findOneAndUpdate(
    { stateHash: b64url(sha256(state)), usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { new: true },
  ).select('+codeVerifier');
  if (!record) return { result: 'invalid_state', platform: 'web' };
  const platform = record.platform;

  if (error || !code) return { result: 'denied', platform };

  const user = await User.findById(record.user);
  if (!user) return { result: 'error', platform };

  let ghUser;
  try {
    const accessToken = await exchangeCode(String(code).slice(0, 200), record.codeVerifier);
    const { status, data } = await githubRequest('/user', { token: accessToken, retries: 1 });
    revokeToken(accessToken);
    if (status !== 200 || !data?.id || !data?.login) throw new Error('Could not read GitHub identity');
    ghUser = data;
  } catch (err) {
    user.github.verificationStatus = GITHUB_VERIFICATION.FAILED;
    user.github.lastVerificationError = String(err.message).slice(0, 300);
    await user.save();
    return { result: 'error', platform };
  }

  // Compare the authenticated identity with the account claimed at registration.
  if (ghUser.login.toLowerCase() !== user.github.submittedUsername) {
    user.github.verificationStatus = GITHUB_VERIFICATION.MISMATCH;
    user.github.lastAttemptUsername = ghUser.login;
    user.github.lastVerificationError = `Signed in as @${ghUser.login}, but you registered @${user.github.submittedUsername}`;
    await user.save();
    return { result: 'mismatch', platform };
  }

  const linkedElsewhere = await User.exists({ 'github.accountId': ghUser.id, _id: { $ne: user._id } });
  if (linkedElsewhere) {
    user.github.verificationStatus = GITHUB_VERIFICATION.FAILED;
    user.github.lastVerificationError = 'This GitHub account is already linked to another TeamUp AI user';
    await user.save();
    return { result: 'already_linked', platform };
  }

  Object.assign(user.github, {
    accountId: ghUser.id,
    username: ghUser.login,
    profileUrl: ghUser.html_url || `https://github.com/${ghUser.login}`,
    avatarUrl: ghUser.avatar_url,
    verificationStatus: GITHUB_VERIFICATION.VERIFIED,
    verifiedAt: new Date(),
    lastVerificationError: undefined,
    lastAttemptUsername: undefined,
  });
  user.status = ACCOUNT_STATUS.ACTIVE;
  try {
    await user.save();
  } catch (err) {
    if (err?.code === 11000) {
      // Lost a race with another user linking the same GitHub account.
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            'github.verificationStatus': GITHUB_VERIFICATION.FAILED,
            'github.lastVerificationError': 'This GitHub account is already linked to another TeamUp AI user',
          },
          $unset: { 'github.accountId': 1, 'github.username': 1 },
        },
      );
      return { result: 'already_linked', platform };
    }
    throw err;
  }

  await enqueueAnalysis(user._id); // asynchronous repository analysis
  return { result: 'verified', platform };
}

/** Where to send the browser after the callback (web route or Android deep link). */
export function callbackRedirectUrl({ result, platform }) {
  const query = `result=${encodeURIComponent(result)}`;
  if (platform === 'native') return `${env.mobileDeepLinkScheme}://oauth/github?${query}`;
  return `${env.frontendUrl}/verify-github?${query}`;
}
