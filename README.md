# TeamUp AI

**Build the right team, faster.** TeamUp AI is a hybrid Android + web app built for the Microland 24-hour hackathon (scenario: *Team Builder + Skill Match with an Agentic AI concierge*). It uses a native shell around a WebView. Students can:

- create and join hackathon or project teams,
- search for GitHub-verified students,
- ask an **Agentic AI concierge** to find teammates.

The concierge ranks candidates on two kinds of evidence: verified GitHub repositories and peer-confirmed completed projects. It explains every recommendation and drafts invitations, but only **you** decide whether they are sent.

| Doc | Purpose |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | Product requirements, mapped to the Microland challenge |
| [APPLICATION_ARCHITECTURE.md](APPLICATION_ARCHITECTURE.md) | System diagram covering web, the Capacitor shell, the API and external services |
| [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md) | Models, relationships, indexes and constraints |
| [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) | The tool-calling agent, GitHub analysis, ranking and the approval flow |
| [SECURITY_AND_SCALABILITY.md](SECURITY_AND_SCALABILITY.md) | Security controls, performance and scaling path |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Code layout and conventions for developers |
| [TEST_REPORT.md](TEST_REPORT.md) | What was tested, what passed, and what is still unverified |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) · [FINAL_CHECKLIST.md](FINAL_CHECKLIST.md) | The 30-minute demo plan and the requirements checklist |
| [TASKS.md](TASKS.md) · [AGENTS.md](AGENTS.md) | Progress tracker and rules for AI coding agents |

## Tech stack
React 19 + Vite 7 · Tailwind CSS v4 + shadcn/ui · Node.js 22 + Express 5 · MongoDB + Mongoose 8 · JWT + bcrypt · GitHub OAuth + REST API · Gemini function calling · Capacitor 8 (Android) · Firebase Cloud Messaging

## Quick start (no MongoDB needed)
```bash
npm run install:all
cp .env.example .env          # set JWT_SECRET (any long random string)
npm run dev:memory            # API on :5000 with in-memory MongoDB + synthetic demo data
npm run dev:frontend          # http://localhost:5173
```
Sign in as `demo@demo.teamup.invalid` / `DemoPass123`. Every demo student uses the same password, with emails such as `priya@`, `rohan@`, `ananya@` and `tara@demo.teamup.invalid`. All demo records are fictional and carry a **"Demo data"** label. The in-memory database is wiped when the process stops.

## Local setup with a real database
1. Install **Node.js 20+** (22 LTS recommended).
2. Start MongoDB, either locally or on a free MongoDB Atlas cluster, and set `MONGODB_URI` in `.env`.
3. Set `JWT_SECRET`. You can generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
4. Run `npm run install:all`.
5. Optionally run `npm run seed` to load the labelled demo dataset. `cd backend && npm run seed -- --reset` removes **only** synthetic records.
6. Start the servers: `npm run dev:backend` and `npm run dev:frontend`.

### Optional integrations
| Feature | Variables | Without it |
|---|---|---|
| GitHub OAuth verification | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_OAUTH_CALLBACK_URL` | New sign-ups can't verify. Demo accounts are already verified. |
| Higher GitHub API limits | `GITHUB_API_TOKEN` (fine-grained, public read only) | Requests are limited to 60/hour, so large scans may end up `PARTIAL` |
| Gemini agent | `GEMINI_API_KEY`, `GEMINI_MODEL` | A deterministic planner runs the same ranking flow and the UI labels it as such |
| Push notifications | `FIREBASE_SERVICE_ACCOUNT_PATH` or `_BASE64`, plus `VITE_PUSH_ENABLED=true` and `google-services.json` | In-app notifications still work |

## GitHub OAuth configuration
1. Go to GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set **Homepage URL** to your `FRONTEND_URL`, for example `http://localhost:5173`.
3. Set **Authorization callback URL** to `<API origin>/api/v1/github/oauth/callback`. It must match `GITHUB_OAUTH_CALLBACK_URL` exactly. For example:
   - local: `http://localhost:5000/api/v1/github/oauth/callback`
   - deployed: `https://<service>/api/v1/github/oauth/callback`
4. Copy the client ID and secret into `.env`. The secret must **never** be put in a `VITE_*` variable.
5. The app requests **no scopes**, so it only sees public profile data. It uses a single-use `state` plus PKCE, and the GitHub token is discarded immediately after the identity check.
   - **Web:** the user returns to `FRONTEND_URL/verify-github?result=…`.
   - **Android:** GitHub opens in the system browser and returns to `teamupai://oauth/github?result=…`. The deep link carries only a result code, never a token.

## Firebase Cloud Messaging setup
1. Create a Firebase project and add an **Android app** with package name `com.teamupai.app`.
2. Download `google-services.json` to `frontend/android/app/google-services.json`. It is git-ignored.
3. Go to **Project settings → Service accounts → Generate new private key**. Store the JSON **outside the repo** and set `FIREBASE_SERVICE_ACCOUNT_PATH`. On a hosted platform, set `FIREBASE_SERVICE_ACCOUNT_BASE64` to the base64-encoded JSON instead.
4. Set `VITE_PUSH_ENABLED=true`, rebuild, and run `npm run cap:sync`. Then enable **Push notifications** under Profile & Settings in the app.

## Android app (Capacitor: native shell + WebView)
Prerequisites: Android Studio (with SDK 36) and JDK 21.
```bash
# .env: VITE_API_BASE_URL=https://<your deployed API>   (the WebView runs on https://localhost)
npm run cap:sync              # builds React → copies into frontend/android
cd frontend && npx cap open android
```
- **Run:** in Android Studio, choose an emulator or a USB-debugging device and press ▶.
- **Debug APK:** use *Build → Build App Bundle(s)/APK(s) → Build APK(s)*, or run `cd frontend/android && ./gradlew assembleDebug`. The output is `app/build/outputs/apk/debug/app-debug.apk`.
- **Release:** use *Build → Generate Signed Bundle/APK*. Keep the keystore out of git.
- **Local HTTP API:** the WebView blocks `http://` calls by default. Either use a deployed HTTPS API or an HTTPS tunnel, or for local testing only set `"allowMixedContent": true` in `capacitor.config.json` and point at `http://10.0.2.2:5000`.

Native features are biometric unlock, Keystore-backed session storage, push notifications, voice input (speech recognition), QR scanning (ML Kit), an offline cache, a network status indicator, deep links and the hardware back button.

## Deployment (recommended for the hackathon)
A **single Cloud Run service** (or Render/Railway) runs the API and serves the built SPA, connected to a **MongoDB Atlas** free cluster. The web app and API then share one HTTPS origin, so the web session cookie is first-party, and the Android app uses that same URL as `VITE_API_BASE_URL`.
```bash
docker build -t teamup-ai .           # multi-stage: builds frontend, then API runtime
# Google Cloud Run (needs gcloud + a project):
gcloud run deploy teamup-ai --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars "^;^NODE_ENV=production;FRONTEND_URL=https://<service-url>;CORS_ORIGINS=https://<service-url>,https://localhost,capacitor://localhost" \
  --set-secrets MONGODB_URI=mongodb-uri:latest,JWT_SECRET=jwt-secret:latest,GITHUB_CLIENT_SECRET=gh-secret:latest,GEMINI_API_KEY=gemini-key:latest
```
After you deploy:
- Update the GitHub OAuth callback URL.
- In Atlas, allow the service's egress IPs, or `0.0.0.0/0` for a hackathon with a strong password.
- Set `VITE_API_BASE_URL=https://<service-url>` for the Android build.
- To load demo data in production, set `ALLOW_DEMO_SEED=true` once and run `npm run seed`. It is clearly labelled and kept separate from real users.

## Scripts
| Command (from repo root) | Description |
|---|---|
| `npm run dev:memory` | Runs the API with in-memory MongoDB and seeded demo data |
| `npm run dev:backend` / `dev:frontend` | Runs the API (`node --watch`) / the Vite dev server, which proxies `/api` |
| `npm test` | Backend tests (in-memory MongoDB) plus frontend tests (Vitest) |
| `npm run lint` · `npm run build` | Frontend ESLint · production build into `frontend/dist` |
| `npm run seed` | Loads or resets the synthetic demo dataset |
| `npm run cap:sync` | Builds the web app and syncs it into the Android project |

## API overview (`/api/v1`)
- `auth`: register, login, logout, me
- `github`: oauth/start, oauth/callback, analytics/me, analytics/refresh, analytics/:id
- `profile`, `dashboard/summary`, `users` (search), `users/:id`
- `teams`: discover, mine, create, update, recruitment, roles, members, leave, cancel, start, completion, join-code
- `invitations`: invite, join-requests, respond, cancel
- `completions`: list, respond (confirm/dispute), withdraw
- `notifications`: list, unread count, mark read · `devices` (push tokens)
- `join-codes`: resolve, request
- `ai`: status, assist, rank, approve

Responses use the format `{ success, message, data, meta? }`. Errors use `{ success:false, error:{ code, message, details? } }`.

## Known limitations
- **Not built or run here:** the Android build and the physical-device features (biometrics, push, speech, QR camera). No JDK or Android SDK was available.
- **Not tested live:** GitHub OAuth, Gemini and Firebase have been tested only with mocked or fixture responses, because no real credentials were available. See [TEST_REPORT.md](TEST_REPORT.md).
- **Analysis queue:** GitHub analysis uses an in-process queue. With several API instances, a hosted queue would be needed; see SECURITY_AND_SCALABILITY.md.
- **Profile images** are URLs, defaulting to the GitHub avatar. There is no file upload.
- **Peer-confirmed completion** means the participating members confirmed the project. It is not independent verification of the project's success.
