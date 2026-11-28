# Demo Script (30 minutes)

**Setup before the demo:**
- Deploy the API. Set `GEMINI_API_KEY` if you have one, and seed the demo data with `ALLOW_DEMO_SEED=true npm run seed`.
- Install the APK on a phone and log the web browser in as `demo@demo.teamup.invalid`.
- Log a second device or browser profile in as `tara@demo.teamup.invalid`. All demo passwords are `DemoPass123`.
- **Fallback:** if the network fails, run `npm run dev:memory` and `npm run dev:frontend` on the laptop.

| Time | Segment | What to show / say |
|---|---|---|
| 0:00–2:00 | **1. Team intro** | Names and roles (frontend, backend/AI, mobile, pitch) |
| 2:00–5:00 | **2. Problem** | Hackathon teams are formed from self-declared skills that nobody can check. We match students on **verified evidence**: GitHub ownership proven through OAuth, technology counts taken from real manifests, and project completions confirmed by teammates. An AI concierge explains its picks and *never acts without approval*. |
| 5:00–8:00 | **3. Application architecture** | [APPLICATION_ARCHITECTURE.md](APPLICATION_ARCHITECTURE.md) diagram: one React codebase in the browser and in the Capacitor **native shell + WebView**, native plugins, the Express API, MongoDB, GitHub, Gemini and FCM. Point out that secrets live only on the server. |
| 8:00–10:00 | **4. Database architecture** | [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md) ER diagram. Point out the unique partial indexes (one pending request per student per team, one GitHub account per user, one completion per team) and the atomic `memberCount < maxSize` update. |
| 10:00–17:00 | **5. Live web + mobile** | **Web:** dashboard (four entry points, real stats) → Join a Team (filters) → team page → Search Users with filter *React* → Priya's profile (verified evidence shown separately from self-declared skills, peer-confirmed history) → Invitations (accept Dev's join request) → notification badge. **Mobile:** the same account in the app, with bottom navigation, light/dark mode and the offline banner (toggle airplane mode on cached screens). |
| 17:00–23:00 | **6. Agentic AI workflow** | On the phone, open FinFlow → **Find teammates with AI** → tap the mic and say *"Find me two React developers and one Node.js developer for my fintech hackathon"* → edit the text → Send. Show the tool steps, candidate cards with the score ring, **Why**, the expanded breakdown (60/40, caps, supporting repositories), the role split, next steps and editable drafts. Remove one candidate, edit a draft, then **Approve** → the confirm dialog → per-invitation results from the server. Say clearly: *the LLM never computes scores; the ranking is deterministic and has two parameters.* |
| 23:00–26:00 | **7. Native capability** | **Biometric unlock:** enable it in Settings, close the app, reopen it and unlock with a fingerprint. **QR join:** the leader shows the QR on the laptop, Tara scans it on the phone, previews the team and confirms; the leader sees the request (and a push if FCM is configured). |
| 26:00–29:00 | **8. Performance, scalability, security** | [SECURITY_AND_SCALABILITY.md](SECURITY_AND_SCALABILITY.md): httpOnly cookie + CSRF on web, Keystore token on Android, OAuth state + PKCE with no scopes and the token discarded, zod validation, rate limits, atomic operations (mention the concurrency tests), cached GitHub analysis with bounded concurrency, prompt-injection handling. Scale-out path: stateless API on Cloud Run, hosted queue, Redis rate limiting. |
| 29:00–30:00 | Close | 105 automated tests passing ([TEST_REPORT.md](TEST_REPORT.md)), public repository, and what we would do next |

**If something fails live:**
- Gemini is down → the UI shows "Deterministic planner" and the flow still works.
- Push isn't configured → in-app notifications still appear.
- There's no camera → type the invite code shown under the QR.
