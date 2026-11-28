// Preloaded (node --import) before every test file so config/env.js sees test settings.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing-000';
process.env.BCRYPT_ROUNDS = '4';
process.env.GITHUB_CLIENT_ID = 'test-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-client-secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.GITHUB_CONCURRENCY = '3';
process.env.GEMINI_API_KEY = '';
process.env.FIREBASE_SERVICE_ACCOUNT_PATH = '';
process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = '';
delete process.env.MONGODB_URI;
