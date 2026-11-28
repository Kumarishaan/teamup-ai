import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load the single project-level .env (repo root). In hosted environments the
// file is absent and variables come from the platform instead.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';

function list(value, fallback = []) {
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function int(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function num(value, fallback) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const port = int(process.env.PORT, 5000);

export const env = {
  nodeEnv: NODE_ENV,
  isProduction: NODE_ENV === 'production',
  isTest: NODE_ENV === 'test',
  port,
  mongodbUri: process.env.MONGODB_URI || '',
  corsOrigins: list(process.env.CORS_ORIGINS, [
    'http://localhost:5173',
    // Capacitor Android WebView origins
    'http://localhost',
    'https://localhost',
    'capacitor://localhost',
  ]),
  appVersion: process.env.npm_package_version || '0.1.0',
  /** Public URL of the web frontend (used for OAuth redirects and QR join links). */
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  /** Custom URL scheme registered by the Android app for deep links. */
  mobileDeepLinkScheme: process.env.MOBILE_DEEP_LINK_SCHEME || 'teamupai',
  /** Serve frontend/dist from the API process (single-service deployment). */
  serveFrontend: bool(process.env.SERVE_FRONTEND, false),

  auth: {
    jwtSecret: process.env.JWT_SECRET || 'krishaan10',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    cookieName: 'teamup_session',
    bcryptRounds: int(process.env.BCRYPT_ROUNDS, 12),
  },

  github: {
    clientId: process.env.GITHUB_CLIENT_ID || 'Ov23liyFqbnS2Jy33aUC',
    clientSecret: process.env.GITHUB_CLIENT_SECRET || '87fd7911090cec23c31cda4b5290068aab109509',
    callbackUrl:
      process.env.GITHUB_OAUTH_CALLBACK_URL || `http://localhost:${port}/api/v1/github/oauth/callback`,
    apiToken: process.env.GITHUB_API_TOKEN || '',
    apiBaseUrl: 'https://api.github.com',
    maxReposToAnalyze: int(process.env.GITHUB_MAX_REPOS, 100),
    concurrency: int(process.env.GITHUB_CONCURRENCY, 4),
    requestTimeoutMs: int(process.env.GITHUB_TIMEOUT_MS, 10_000),
    manualRefreshCooldownMinutes: int(process.env.GITHUB_REFRESH_COOLDOWN_MIN, 10),
  },

  ranking: {
    githubWeight: num(process.env.RANKING_GITHUB_WEIGHT, 0.6),
    platformWeight: num(process.env.RANKING_PLATFORM_WEIGHT, 0.4),
    githubCap: int(process.env.RANKING_GITHUB_CAP, 10),
    platformCap: int(process.env.RANKING_PLATFORM_CAP, 5),
  },

  ai: {
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    maxToolCalls: int(process.env.AI_MAX_TOOL_CALLS, 8),
    timeoutMs: int(process.env.AI_TIMEOUT_MS, 45_000),
  },

  firebase: {
    serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
    serviceAccountBase64: process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '',
  },
};

/**
 * Fail fast on configuration that must exist. Optional integrations
 * (GitHub, Gemini, Firebase) degrade gracefully and report "not configured".
 */
export function validateEnv() {
  const missing = [];
  if (env.isProduction && !env.mongodbUri) missing.push('MONGODB_URI');
  if (!env.isTest && !env.auth.jwtSecret) missing.push('JWT_SECRET');
  if (env.auth.jwtSecret && env.auth.jwtSecret.length < 32 && env.isProduction) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

export const integrations = {
  githubOAuthConfigured: () => Boolean(env.github.clientId && env.github.clientSecret),
  geminiConfigured: () => Boolean(env.ai.geminiApiKey),
  firebaseConfigured: () => Boolean(env.firebase.serviceAccountPath || env.firebase.serviceAccountBase64),
};
