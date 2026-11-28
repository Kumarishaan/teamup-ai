# TeamUp AI: Task Tracker

Legend: `[x]` done and verified · `[~]` done but not verified (the note says why) · `[ ]` not done
Verification details are in [TEST_REPORT.md](TEST_REPORT.md). Last full run: 2026-11-28. Backend 90/90, frontend 15/15, lint clean, build OK, browser smoke test passed.

## Phase 1: Project initialization ✅
- [x] Monorepo (`backend/`, `frontend/`), single root `.env`, Express app factory, central error handling, standard response format, CORS, health check, routing, API client, docs

## Phase 2: Database models + seed ✅
- [x] User, StudentProfile, GitHubAnalytics, Team, Invitation, ProjectCompletion, Notification, DeviceToken (plus Session, OAuthState, JoinToken)
- [x] Unique and partial indexes: GitHub account, one pending request per team and student, one completion per team, notification dedupe, device token
- [x] Completion counts derived from `ProjectCompletion.creditedUsers`; the profile cache is server-maintained only
- [x] Synthetic seed (`npm run seed`, `dev:memory`): `.invalid` domains, negative GitHub IDs, labelled "Demo"
- [x] ER diagram in ARCHITECTURE.md and DATABASE_ARCHITECTURE.md

## Phase 3: Authentication ✅
- [x] Register (mandatory GitHub URL), login, logout, `/auth/me`; bcrypt; JWT backed by a session record; httpOnly cookie on web and bearer token on native; CSRF header
- [x] Validation, auth rate limiting, consistent errors, pending-verification gating
- [x] Landing, login and signup pages; password visibility toggle; auth context; protected routes
- [x] 11 tests

## Phase 4: GitHub OAuth ✅ (logic) / [~] live
- [x] URL parsing, single-use state plus PKCE, no scopes, identity comparison, mismatch, one GitHub account per user, token never stored
- [x] Verify page with pending, verified, failed and mismatch states; badge; redirect to onboarding; Android external browser plus `teamupai://` deep link
- [x] Tests for mismatch, duplicate link, invalid/replayed state, success and native redirect
- [~] **Live OAuth not verified.** No real OAuth app credentials were available.

## Phase 5: GitHub analysis ✅ (fixtures) / [~] live
- [x] Pagination, fork/empty/archived handling, Languages API, manifest and config detection (22 technologies, monorepos), each technology once per repository, evidence stored
- [x] Async queue, bounded concurrency, timeouts, retries, rate-limit handling, COMPLETE/PARTIAL/FAILED/empty states, manual refresh cooldown
- [x] Analytics UI with counts, technology bars, supporting repositories, evidence, progress, last sync and refresh
- [~] **Live scan of a real account not run.** Only fixture responses were used.

## Phase 6: UI foundation, profile, dashboard ✅
- [x] Onboarding and profile settings; dashboard with four entry points and real stats; sidebar and bottom nav; persistent light/dark/system theme; skeleton, empty and error states

## Phase 7: Create a Team ✅
- [x] Create, update, recruitment toggle, roles, cancel; leader-only; validation; form with skill and role tags; 5 tests

## Phase 8: Join a Team ✅
- [x] Discovery with search, filters and pagination; team page; join request with leader approval; all guards tested

## Phase 9: Search Users ✅
- [x] Search by name, @github, skill and detected technology, plus college, availability and interest filters; cards; profile page with evidence and history; invite to my team; no private data

## Phase 10: Invitations, requests, My Teams, notifications ✅
- [x] Full lifecycle; atomic membership; concurrency tests; leave, remove and assign role; My Teams page; in-app notifications with unread count and mark read

## Phase 11: Peer-confirmed completion ✅
- [x] Lifecycle; immutable snapshot; all non-leaders must confirm; dispute and resubmit; withdraw; idempotent credit; audit log; UI labelled "peer-confirmed"

## Phase 12: Deterministic ranking ✅
- [x] Two parameters (60/40); fixed caps; coverage; each repository counted once; redistribution only for a genuine zero; unavailable evidence flagged; deterministic ties; role assignment; documented

## Phase 13: AI agent ✅
- [x] Nine tools; bounded loop; validated output; prompt-injection handling; approval endpoint; deterministic fallback
- [x] **Live Gemini verified (2026-11-28, `gemini-3.5-flash-lite`, Atlas demo data):** mode AGENT, `recommendTeam` → 3× `draftInvitation`, AI-written drafts, nothing sent

## Phase 14: AI assistant UI ✅
- [x] Chat, suggested prompts, progress indicator, team selection, candidate cards with breakdown and evidence, editable drafts, remove/approve/reject, real results; frontend tests

## Phase 15: Capacitor Android [~]
- [x] Capacitor 8 configured, Android platform added and synced, permissions, deep link, platform utilities, native abstractions with web fallbacks
- [~] **Gradle/APK build not run.** No JDK or Android SDK was available.

## Phase 16: Biometrics + offline cache [~]
- [x] Biometric unlock of a Keystore-stored session (no password stored); IndexedDB cache with offline banner, refresh on reconnect and clearing on logout
- [~] **Device verification pending.** See the checklist in TEST_REPORT.md.

## Phase 17: Push notifications [~]
- [x] FCM registration, token refresh and multi-device support, Admin SDK sending, invalid token cleanup, dedupe, tap routing, logout revocation; backend tests with a mocked Admin SDK
- [~] **Needs a Firebase project and a device.**

## Phase 18: Voice input [~]
- [x] Native speech plugin plus Web Speech fallback, permission and error handling, never auto-submits; component tests
- [~] **Native device verification pending.**

## Phase 19: QR joining ✅ (web) / [~] native scan
- [x] Secure codes, expiry, revoke and regenerate, QR image, resolve → preview → confirm, leader approval preserved; 5 tests; web code entry smoke-tested
- [~] **Native ML Kit scanning needs a device.**

## Phase 20: UI/UX polish ✅
- [x] Consistent design system, responsive desktop and mobile layouts, safe areas, accessible controls, confirmation dialogs. Checked visually on desktop and a 390 px mobile viewport.

## Phase 21: Testing ✅
- [x] TEST_REPORT.md; 8 bugs found and fixed

## Phase 22: Deployment prep ✅ / [ ] deployment
- [x] Dockerfile (single service), `.dockerignore`, production configuration, `.env.example`, README deployment, OAuth, Firebase and Android guides, labelled demo dataset, secret scan
- [ ] **Not deployed.** Needs your hosting account and an Atlas URI. Docker image not built (Docker unavailable).

## Phase 23: Final docs ✅
- [x] APPLICATION_ARCHITECTURE, DATABASE_ARCHITECTURE, AI_ARCHITECTURE, SECURITY_AND_SCALABILITY, DEMO_SCRIPT, FINAL_CHECKLIST

## Remaining manual steps
1. Create the public GitHub repository and push.
2. Configure Atlas, the GitHub OAuth app, Gemini and Firebase credentials.
3. Deploy, then build the APK in Android Studio and run the device checklist.
