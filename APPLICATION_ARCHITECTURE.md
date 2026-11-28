# Application Architecture

TeamUp AI is **one React codebase** that ships two ways: as a website, and inside the **Capacitor native Android shell** as a WebView. Both talk to one **Express REST API**. Only the API holds credentials for MongoDB, GitHub, Gemini and Firebase.

```mermaid
flowchart LR
  subgraph Clients
    WEB["Web browser<br/>React 19 SPA (Vite, Tailwind, shadcn/ui)"]
    subgraph ANDROID["Android app — Capacitor native shell"]
      WV["WebView<br/>same React build (https://localhost)"]
      PL["Native plugins<br/>Biometric auth · Secure storage (Keystore)<br/>Push (FCM) · Speech recognition<br/>ML Kit QR scanner · Network · Browser · App links"]
      WV <--> PL
    end
  end

  WEB -- "HTTPS /api/v1<br/>httpOnly cookie + CSRF header" --> API
  WV -- "HTTPS /api/v1<br/>Bearer token" --> API

  subgraph SERVER["Node.js 22 · Express 5 REST API"]
    API["Routers → validation (zod) → auth/rate limits"]
    SVC["Services<br/>auth · github · teams · invitations · completions<br/>ranking (deterministic) · ai agent · qr · notifications"]
    Q["In-process GitHub analysis queue<br/>(bounded concurrency)"]
    API --> SVC --> Q
  end

  SVC --> DB[("MongoDB<br/>Mongoose models")]
  SVC -- "OAuth (no scopes) + REST API" --> GH["GitHub"]
  Q -- "repos · languages · manifests" --> GH
  SVC -- "function calling (server-side key)" --> GEM["Gemini API"]
  SVC -- "Admin SDK" --> FCM["Firebase Cloud Messaging"]
  FCM -. push .-> PL
  GH -. "OAuth redirect → teamupai:// deep link" .-> PL
```

## Request paths
| Client | Session transport | API base URL |
|---|---|---|
| Web (dev) | httpOnly `SameSite=Lax` cookie + `X-Requested-With` header | `/api/v1` through the Vite proxy |
| Web (prod) | Same as dev | Same origin, because the API serves `frontend/dist` |
| Android | Bearer JWT stored with Keystore encryption and optionally unlocked by biometrics | Absolute `VITE_API_BASE_URL` (HTTPS) |

## Native shell + WebView responsibilities
| Layer | Implements |
|---|---|
| **Web layer** (React, runs in browser and WebView) | All workflows, forms, search/filter, dashboards, the AI chat, team pages and the offline cache (IndexedDB) |
| **Native layer** (Capacitor plugins under `src/lib/native/*`) | Biometric unlock, secure token storage, push registration and tap routing, speech-to-text, QR scanning, connectivity events, the external-browser OAuth return and the back button |

Every native call goes through an abstraction that checks `Capacitor.isNativePlatform()`. In a browser, each feature falls back to a web equivalent (Web Speech API, typed invite codes, in-app notifications) or reports that it is unsupported. The web build never crashes because a plugin is missing.

## Key end-to-end flows
1. **Onboarding:** sign up (GitHub URL required) → GitHub OAuth proves ownership → an asynchronous repository scan runs → profile setup → dashboard.
2. **Team building:** create a team → others discover it and send join requests, or the leader invites them → the leader or invitee accepts → membership is added atomically.
3. **AI workflow:** the user states a goal → the agent calls tools (`recommendTeam`, `rankCandidates`, `draftInvitation`, …) → it returns explainable, ranked candidates and editable drafts → the **user approves** → the approval endpoint sends invitations after server-side validation.
4. **Completion:** the leader starts the project → submits completion evidence → every teammate confirms → each participant earns one peer-confirmed credit.
5. **QR joining:** the leader generates a QR code → a student scans it (Android) or types the code (web) → previews the team → confirms → a join request goes to the leader.

See [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md), [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) and [SECURITY_AND_SCALABILITY.md](SECURITY_AND_SCALABILITY.md).
