# TeamUp AI: Test Report

**Run date:** 2026-11-28 · **Environment:** Windows 11, Node.js 22.23.5 (portable), Chrome (headless, for the browser smoke test).
Nothing below is marked as passed unless it actually ran.

## Summary
| Suite | Command | Result |
|---|---|---|
| Backend API + services (in-memory MongoDB 8, real Mongoose queries) | `npm run test:backend` | ✅ **90 / 90 passed** (24 suites, ~39 s) |
| Frontend components and logic (Vitest + Testing Library, jsdom) | `npm run test:frontend` | ✅ **15 / 15 passed** |
| Frontend lint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Frontend production build | `npm run build` | ✅ Built (largest chunk 372 kB, 111 kB gzipped) |
| Capacitor sync | `npx cap add android` + `npx cap sync android` | ✅ Android project generated, 9 plugins registered |
| Browser smoke test, desktop 1366×900 + mobile 390×844 | `tools/e2e-smoke.mjs` against `dev:memory` + Vite | ✅ All steps passed, **0 console or page errors**, no horizontal overflow on mobile |
| Single-service mode (API serving the SPA) | Manual `curl` checks | ✅ SPA fallback, JSON 404s under `/api` and security headers all confirmed |
| Repository secret scan | `grep` for keys, tokens, private keys and credentialed URIs | ✅ Nothing found. Only `.env.example` exists. |
| Android Gradle build / APK | — | ❌ **Not run.** No JDK or Android SDK on this machine. |
| Docker image build | — | ❌ **Not run.** Docker is not installed. |

## What the automated tests cover
**Authentication (11).** These tests cover:
- registration with a mandatory GitHub URL, bcrypt hashing and an httpOnly cookie for web clients;
- case-insensitive rejection of duplicate emails and full input validation;
- native bearer login and identical 401 responses for an unknown email and a wrong password;
- protected endpoints and immediate session revocation on logout;
- the CSRF header requirement for cookie-authenticated writes;
- the pending-verification gate, and rejection of client attempts to set verification status or completion counts.

**GitHub (23).**
- *Detection:* aliases, URL parsing (repository URLs, look-alike hosts, credentials and reserved paths are rejected), the language share threshold, and the npm, Python and JVM manifest rules (a React SPA is not counted as Node.js).
- *Safety and counting:* malformed manifests are ignored, README files are never used, nested monorepo manifests are found, vendored folders are skipped, and each technology counts once per repository.
- *Aggregation:* forks and empty repositories are excluded, and archived repositories are tracked.
- *Scans against fixture responses:* pagination across 106 repositories; the 100-repository cap gives an honest PARTIAL; a failing repository gives PARTIAL; a mid-scan rate limit gives PARTIAL with a reset time; a listing failure gives FAILED; an empty account gives COMPLETE with zero counts; manual refresh cooldown.
- *OAuth against a mocked GitHub:* success stores the stable account ID and leaves no token in the redirect or the database, and the token is revoked; state is single-use; forged state is rejected; mismatch is detected; one GitHub account cannot link to two users; the native platform redirects to the deep link.

**Teams and discovery (7).** These tests cover:
- the leader is created as the first member, and skills are normalized;
- size, deadline and required-field validation;
- leader-only management, and the maximum size cannot drop below the member count;
- cancelling a team cancels pending invitations and notifies members;
- discovery filters (search, type, technology, recruitment) and pagination;
- join requests need leader approval and are blocked when duplicate, from a member, or for closed or full teams;
- the team closes recruitment automatically when full.

**Invitations and membership (7).** These tests cover:
- the full invite → accept flow with the proposed role, and notifications;
- authorization for each direction;
- no duplicate pending requests in either direction;
- cancel, reject and repeat-response handling;
- unverified students and the user themself cannot be invited;
- **concurrency:** 6 parallel acceptances for 2 open seats produce exactly 2 members, and the 4 failed claims roll back to PENDING;
- **concurrency:** the same invitation accepted 5 times in parallel adds the member once;
- leaving, removal and role assignment permissions.

**Peer-confirmed completion (7).** These tests cover:
- the full lifecycle, with credit given only after all confirmations and exactly once per member, plus the audit log;
- solo projects are rejected and duplicate submissions blocked;
- leader-only submission, and only non-leader participants confirm;
- a dispute blocks credit, and resubmission takes a new snapshot that includes the new member;
- the roster is frozen while completion is pending;
- **concurrency:** parallel final confirmations award credit once;
- the repository URL must be a GitHub repository.

**Ranking (10).**
- *Formula:* 60/40 weights with caps; caps limit repository-count manipulation; multi-technology coverage counts each repository once; forks never count.
- *Edge cases:* platform weight is redistributed when it is zero for everyone; GitHub weight is redistributed only when the evidence is *genuinely* zero (unavailable evidence is not treated as zero); new users score 0; ties are broken deterministically.
- *Database:* filters work (self, members, unavailable students; declared skills make someone eligible but are not scored); different students are assigned per role; team capacity is respected.

**AI agent with a mocked LLM (8).** These tests cover:
- tool calls return real candidates and scores from the ranking service;
- model-written drafts are kept, and invented candidate IDs in drafts and in the role split are dropped;
- template drafts fill the gaps;
- the system prompt marks tool data as untrusted, and the API key never appears in responses;
- **no invitations are created by `/ai/assist`**;
- the tool-call budget is enforced;
- an LLM error falls back to the deterministic planner, and so does a missing key;
- an empty candidate pool is handled;
- "complete my team" uses the team's skills, and users cannot use teams they are not on;
- the natural-language goal parser works;
- `/ai/approve` sends only what was approved, with full validation and per-item results (duplicate requests and non-leaders are rejected).

**QR codes and notifications (10).**
- *QR codes:* the alphabet is unbiased and input is normalized; the full generate → resolve → request flow still needs leader approval; the payload contains no tokens; regenerating revokes old codes; expired, revoked, malformed and unknown codes are rejected; capacity, recruitment status and membership are enforced; unverified users are blocked.
- *Notifications and push:* list, unread count, mark read and mark all; a user cannot read another user's notifications; push goes to all devices (using a mocked Firebase Admin client), invalid tokens are removed, duplicate events are suppressed and tap routing data is included; push is DISABLED but in-app notifications still work when Firebase is not configured; logout removes that session's devices; a token moves to the new user on a shared device.

**Search, dashboard and seed data (4 including health).**
- *Search:* by name, GitHub username, skill text and detected technology; filters by college, availability and interests; the viewer and unverified users are excluded; no email or password hash is exposed; regex input is escaped.
- *Dashboard:* the summary reflects real data.
- *Seed:* demo users are labelled SYNTHETIC; there are no fake github.com links; the demo login works; ranking uses the dataset; reset removes only synthetic records.
- *Health:* health, 404, malformed JSON and CORS allow/block.

**Frontend (15).**
- *AI approval:* nothing is sent before approval; edited drafts and removed candidates are respected; the confirmation dialog shows exactly what will be sent; per-item results from the backend are displayed, including failures; rejecting sends nothing; a led team is required.
- *CandidateCard:* the score breakdown, repository links and the demo and partial-evidence labels.
- *VoiceButton:* partial and final transcripts go into the prompt and are never submitted; denied permission and unsupported devices are handled.
- *Offline cache and helpers:* the cache is namespaced per user and cleared on logout; route guards; signup and team validation; API error normalization.

## Browser smoke test (headless Chrome against the real stack)
1. Desktop (demo user): landing page, sign-in, and a dashboard showing the four primary entry points.
2. Join a Team (6 teams), team details, Search Users filtered to React, and a student profile with GitHub evidence.
3. My Teams, then the AI Assistant on FinFlow: two React developers and one Node.js developer were recommended in deterministic mode. The score breakdown expanded, and approving sent 3 of 3 invitations, with results shown from the server.
4. Invitations: a join request was accepted, with a toast. Notifications, Completions, GitHub Analytics and Profile pages all loaded.
5. **Dark mode** persisted across navigation.
6. Leader QR: the invite code was generated. Create Team validation showed 3 inline errors.
7. Mobile viewport (another demo user): opened `/join/<code>`, previewed the team, confirmed and sent a join request. Assistant and Join a Team layouts were checked. No horizontal overflow and 0 console errors.

## Bugs found and fixed during testing
| Bug | Fix |
|---|---|
| `npm install --prefix` added the root package as a dependency of each app | The `install:all` script now uses `cd` |
| `node --test tests/` fails on Node 22 | The test script now uses a glob |
| `z.coerce.boolean()` treated `"false"` as true in query strings | Added a `queryBool` helper, with a regression test |
| A duplicate completion submission returned a generic CONFLICT instead of `DUPLICATE_COMPLETION` | The duplicate check now runs before the lifecycle check |
| The sticky approval panel overlapped the sticky chat input on desktop | The approval panel now flows inline |
| CSP `upgrade-insecure-requests` would break plain-HTTP local testing of the single-service mode | That directive is now enabled only in production |
| An offline cold start could throw if `localStorage` was unavailable | The read is now guarded |
| The assistant placeholder was cut off at phone width | Shortened |

## Untested or unverified
| Area | Status | What is needed |
|---|---|---|
| **Live GitHub OAuth** | Logic tested against a mocked GitHub only | A real OAuth app plus a browser run (web), and the deep-link return on Android |
| **Live GitHub REST scanning** | Fixture responses only | `GITHUB_API_TOKEN`, then a scan of a real account to compare the counts |
| **Gemini agent mode** | ✅ Verified live via the API on 2026-11-28 (`gemini-3.5-flash-lite`): mode AGENT, tools `recommendTeam` → 3× `draftInvitation`, AI-written drafts, nothing sent. Not yet exercised through the browser UI. | Try the suggested prompts in the UI |
| **Firebase push delivery** | Backend logic tested with a mocked Admin SDK | A Firebase project, `google-services.json`, a service account, and a device |
| **Real MongoDB / Atlas** | All tests used MongoDB 8 in memory, which runs the same query engine | Point `MONGODB_URI` at Atlas and run the seed and smoke test |
| **Android APK build** | Not run (no SDK or JDK) | Android Studio: `./gradlew assembleDebug` |
| **Docker image** | Not built (Docker unavailable) | `docker build .` and run with production env variables |

## Physical-device test checklist (Android)
1. App launches in the WebView, deep links in the app work, and the back button navigates or exits.
2. Sign up → **Verify with GitHub** opens the system browser → the app returns through `teamupai://oauth/github` → the status shows verified.
3. Enable **biometric unlock** in Settings → force-stop the app → relaunch → the fingerprint prompt appears. Check cancel → "Sign in with password", and an expired session → password login.
4. **Offline:** load Dashboard, Join a Team, a profile and My Teams → enable airplane mode → the screens show the "Offline — cached data" banner and actions are refused → reconnect and the data refreshes automatically.
5. **Push:** enable it in Settings → grant notification permission (Android 13+) → from another account, invite this user → the notification arrives → tapping it opens Invitations. Then log out and check that no more pushes arrive.
6. **Voice:** tap the mic in the AI Assistant → grant the microphone permission → speak → the text appears in the editable field, and nothing is sent until Send is tapped. Deny the permission and check the message.
7. **QR:** leader generates a QR → another phone taps **Scan QR code** → grants camera permission → sees the team preview → confirms → the leader receives the request.
8. **Theme:** switch light/dark/system and confirm it persists after the app restarts. Check safe areas on a notched or gesture-navigation device.
