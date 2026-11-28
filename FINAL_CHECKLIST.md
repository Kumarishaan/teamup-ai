# Final Checklist: Microland Requirements vs Implementation

✅ Implemented and verified (automated tests and/or the browser smoke test) · 🟡 Implemented, but needs credentials or a device to verify · ❌ Not done

| Requirement | Status | Where / evidence |
|---|---|---|
| Native shell + WebView (hybrid) | 🟡 | Capacitor 8 Android project generated and synced, with the manifest customised. **Not built:** no Android SDK or JDK was available. |
| Profile | ✅ | Onboarding plus Profile & Settings. Verified GitHub evidence is shown separately from self-declared skills. |
| Light / dark theme | ✅ | Persistence across navigation confirmed in the browser. Light, dark and system options are available. |
| Biometric login | 🟡 | `@aparajita/capacitor-biometric-auth` unlocks the Keystore-stored session, with fallback to the password. Needs a physical device. |
| Offline cache | ✅ / 🟡 | IndexedDB cache per user, a cached-data banner, actions refused while offline, refresh on reconnect and clearing on logout. The logic is unit-tested; the full airplane-mode check on a device is pending. |
| Push notifications | 🟡 | The backend Admin SDK, token lifecycle and deduplication are tested with a mock. Needs a Firebase project, `google-services.json` and a device. |
| Web workflows | ✅ | Every flow runs in the browser (smoke test). |
| Forms | ✅ | Signup, login, onboarding, create/edit team, join request, completion, dispute and invite forms, with inline validation, loading and error states. |
| Search and filtering | ✅ | Join a Team (search, type, technology, recruitment, open positions) and Search Users (name, @github, skills, detected technology, college, availability, interests), both paginated. |
| Dashboard | ✅ | Four primary entry points plus real statistics. |
| Agentic AI (goal → tools → 1–2 tasks) | ✅ | Tested with a mocked Gemini, and verified live with Gemini (`gemini-3.5-flash-lite`): tool calls, ranked picks and AI-written drafts, with nothing sent. The deterministic fallback also ran end to end in the browser. |
| Explainable recommendations | ✅ | "Why", the score breakdown, per-technology counts, coverage and supporting repositories. |
| Explicit human approval | ✅ | A confirmation dialog, then `/ai/approve` with server-side validation. Tests show nothing is sent before approval. |
| Voice input on mobile | 🟡 | Native speech plugin plus Web Speech fallback. Transcripts fill the editable field and are never auto-sent. The UI logic is tested; a device check is needed. |
| QR team joining | ✅ / 🟡 | Secure codes, expiry, revocation and the web code-entry flow are tested and smoke-tested. Native ML Kit scanning needs a device. |
| Backend + database integration | ✅ | Express + MongoDB. 90 backend tests run against a real MongoDB engine (in memory). |
| 2–3 end-to-end workflows | ✅ | (1) Create team → join request → approve. (2) AI recommend → approve → invitations. (3) QR code → join request. Completion confirmation is covered by API tests. |
| Live mobile and web application | 🟡 | Web runs locally, and single-service mode was checked. **Not deployed:** deployment needs your GCP or Render account and an Atlas URI. |
| Public GitHub repository | ❌ | This folder is not a git repository yet. Create the repo and push; the secret scan is clean. |
| Architecture diagram (deliverable) | ✅ | APPLICATION_ARCHITECTURE.md and DATABASE_ARCHITECTURE.md (Mermaid) |
| Performance / scalability / security (deliverable) | ✅ | SECURITY_AND_SCALABILITY.md |
| GitHub OAuth ownership verification | 🟡 | State, PKCE, mismatch handling and uniqueness are tested against a mocked GitHub. Live OAuth needs your OAuth app credentials. |
| GitHub technology-wise project counts | ✅ / 🟡 | Tested with fixture responses. A live scan of a real account has not been run. |
| Two-parameter deterministic ranking | ✅ | 10 ranking tests |
| Peer-confirmed completion | ✅ | 7 tests, including concurrency |
| No organization accounts | ✅ | There is a single User/Student account type. |

## Before the demo: manual steps
1. Create the **public GitHub repo** and push the code. Never commit `.env`.
2. Create a **MongoDB Atlas** cluster and a **GitHub OAuth app** (with the callback URL), and optionally a **Gemini key** and a **Firebase** project.
3. **Deploy** (README → Deployment), then update the OAuth callback and `VITE_API_BASE_URL`.
4. In Android Studio, build the APK (`npm run cap:sync`, then *Build APK*) and run through the device checklist in TEST_REPORT.md.
