# TeamUp AI: Developer Architecture

This file covers code layout and conventions. For the system picture, see [APPLICATION_ARCHITECTURE.md](APPLICATION_ARCHITECTURE.md). Data, AI and security each have their own documents: [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md), [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) and [SECURITY_AND_SCALABILITY.md](SECURITY_AND_SCALABILITY.md).

## Repository layout
```
/                         root scripts, single .env, Dockerfile, documentation
├── backend/
│   ├── src/
│   │   ├── app.js        Express app factory (helmet, CORS, cookies, routes, optional SPA serving)
│   │   ├── server.js     env validation, DB connect, listen, graceful shutdown
│   │   ├── config/       env.js (typed config + integration flags), db.js
│   │   ├── middleware/   auth.js (session, CSRF, requireVerified), rateLimit.js, errorHandler.js
│   │   ├── models/       Mongoose models + enums (one file per model)
│   │   ├── modules/      auth · github · users · teams · invitations · completions
│   │   │                 ranking · ai · notifications · qr   (each: *.service.js + *.routes.js)
│   │   ├── seed/         synthetic demo dataset
│   │   ├── routes/       /api/v1 router + health
│   │   └── utils/        ApiError, apiResponse, validation (zod), serializers, technologies, github URL parsing
│   ├── scripts/          seed.js, dev-memory.js (in-memory MongoDB + seed + API)
│   └── tests/            node:test + supertest + mongodb-memory-server
├── frontend/
│   ├── src/
│   │   ├── api/          axios client (cookie/CSRF on web, bearer on native) + endpoints.js
│   │   ├── context/      Auth (incl. biometric lock), Theme, Network, Toast
│   │   ├── hooks/        useApiQuery (offline cache fallback), useAction (offline-safe mutations)
│   │   ├── lib/native/   Capacitor abstractions with browser fallbacks
│   │   ├── lib/          config, offlineCache (IndexedDB), technologies, utils
│   │   ├── components/   ui/ (shadcn-style primitives), common/, layout/, teams/, users/, github/, ai/
│   │   ├── pages/        public/ (landing, auth, verify) and app/ (all signed-in screens)
│   │   └── test/         Vitest + Testing Library
│   ├── android/          Capacitor native project (generated; manifest customised)
│   └── capacitor.config.json
└── tools/e2e-smoke.mjs   browser smoke test (puppeteer-core)
```

## Conventions
- **Services** hold the business logic and authorization and know nothing about `req`/`res`. **Routes** validate input (`validate({ body, query, params })` → `req.valid`), call services and respond with `sendSuccess`/`sendCreated`. Failures throw `ApiError`.
- **No `asyncHandler` needed:** Express 5 forwards rejected promises to the error middleware.
- **Response format:** success is `{ success, message, data, meta? }`, and errors are `{ success:false, error:{ code, message, details? } }`.
- **Error codes:**
  - general: `BAD_REQUEST`, `UNAUTHORIZED`, `SESSION_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `VALIDATION_ERROR`, `RATE_LIMITED`;
  - domain-specific: `GITHUB_VERIFICATION_REQUIRED`, `TEAM_FULL`, `DUPLICATE_REQUEST`, `ALREADY_MEMBER`, `RECRUITMENT_CLOSED`, `SOLO_PROJECT`, `DUPLICATE_COMPLETION`, `CODE_EXPIRED`, `CODE_REVOKED`, `INVALID_CODE`.
- **Circular imports** are avoided with small injection points. For example, `setAnalysisNotifier` is wired in `app.js`.
- **Test seams** for external services: `setGitHubFetch`, `setLlmClient` and `setMessagingForTests`.

## Request lifecycle
```
helmet → CORS allowlist → JSON (100 kB) → cookies → /api/v1 router
  → authenticate (JWT + Session lookup, CSRF for cookie writes) → requireVerified → rate limit
  → validate (zod) → service (authorization + atomic Mongo ops) → sendSuccess | throw ApiError → errorHandler
```

## Database relationships (summary)
```mermaid
erDiagram
  USER ||--|| STUDENT_PROFILE : has
  USER ||--o| GITHUB_ANALYTICS : evidence
  USER ||--o{ TEAM : leads
  TEAM }o--o{ USER : members
  TEAM ||--o{ INVITATION : has
  TEAM ||--o| PROJECT_COMPLETION : "one per team"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ DEVICE_TOKEN : registers
  TEAM ||--o{ JOIN_TOKEN : "QR codes"
```
Fields, indexes and constraints are in [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md).

## Ranking formula (summary)
`Final = 0.6 × GitHub + 0.4 × Platform`
- `GitHub = 100 × min(R,10)/10 × coverage`, where R is the number of distinct relevant eligible repositories.
- `Platform = 100 × min(P,5)/5`, where P is the number of peer-confirmed completions.

Weights and caps are configurable through `RANKING_*` env variables. Availability, skills, membership and capacity are filters only, and a weight is redistributed only when its component is genuinely zero for everyone. The full rationale and limitations are in [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md#4-deterministic-two-parameter-ranking-modulesranking).

## Configuration
A single root `.env` serves both apps (see [.env.example](.env.example)). The backend reads it in `config/env.js`, and Vite reads it with `envDir: '..'`, bundling **only** `VITE_*` values. `integrations.*Configured()` flags let GitHub OAuth, Gemini and Firebase degrade gracefully when they are not configured.
