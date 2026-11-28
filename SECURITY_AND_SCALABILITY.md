# Security, Performance and Scalability

✅ = implemented and covered by automated tests · ☑️ = implemented but not tested automatically · 🔜 = future improvement

## Authentication and sessions
- ✅ Passwords are hashed with **bcrypt**: cost 12 in production (configurable) and 4 in tests. Login compares against a dummy hash when the email is unknown, so response timing doesn't reveal which emails exist, and the error message is identical either way.
- ✅ **Session tokens.** Each session is a **JWT (HS256)** whose `jti` is tied to a server-side `Session` record. That lets logout revoke a single device instantly, and a TTL index removes expired sessions.
- ✅ **Web clients** get an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production) that JavaScript cannot read.
  - Cookie-authenticated writes must also carry an `X-Requested-With: TeamUpAI` header as CSRF protection. A browser can only send that header cross-site after a CORS preflight, and the allowlist rejects those.
- ☑️ **Android** receives a bearer token. It is stored with Keystore-backed encryption (`@aparajita/capacitor-secure-storage`) and can be gated behind biometrics. Passwords are never stored, and `android:allowBackup="false"`.
- ✅ **Pending verification.** Users who have not verified their GitHub account cannot reach teams, search, the AI, invitations, completions or QR codes. The API returns `GITHUB_VERIFICATION_REQUIRED`.

## GitHub OAuth
- ✅ **No scopes requested**, so the app sees public profile data only.
- ✅ **State and PKCE.** The `state` value is random (256-bit) and **single-use**: only its hash is stored, it is consumed atomically and it expires after 10 minutes. PKCE uses S256.
- ✅ **Identity check.** The authenticated GitHub login must match the URL submitted at registration; otherwise the user gets `MISMATCH`. The stable numeric `accountId` is unique across users, which a race-safe unique index enforces.
- ✅ **Token handling.** The access token is used once on the server, revoked straight away (best effort), and never stored, logged, sent to the client or passed to the LLM. The redirect carries only a result code, and the client re-reads `/auth/me`.

## Authorization and data integrity
- ✅ **Ownership checks happen in the service layer:**
  - only leaders manage teams, roles, members, QR codes and completion submission;
  - only the invitee answers an invitation, and only the leader answers a join request;
  - only the sender can cancel;
  - only non-leader participants confirm or dispute a completion.
- ✅ **Atomic updates.** Membership and capacity changes, request claiming and completion credit are atomic and conditional. Concurrency tests show 6 parallel acceptances for 2 open seats produce exactly 2 members, and parallel final confirmations give credit exactly once.
- ✅ **Duplicate prevention.** Unique indexes block duplicate emails, GitHub links, pending invitations, completion records, device tokens and notification events.
- ✅ **Protected fields.** Users cannot write verification status, analytics or completion counts. The profile schema whitelists editable fields, and a test checks this.

## Input validation and abuse protection
- ✅ **zod schemas** check every body, query and route parameter (types, lengths, enums, ObjectIds, http(s)-only URLs).
- ✅ **Regex search input is escaped.** This prevents ReDoS and regex injection.
- ✅ **Express 5's simple query parser** keeps `?a[$ne]=` from producing operator objects.
- ✅ **Request bodies** are limited to 100 KB, and malformed JSON returns a 400.
- ☑️ **Rate limits:**

  | Area | Limit |
  |---|---|
  | Auth | 20 per 15 min per IP |
  | AI | 8 per minute per user |
  | Invite codes | 30 per 15 min per user |
  | Writes | 60 per minute per user |
  | GitHub manual refresh | 1 per 10 min (atomic) |

- ✅ **CORS** uses an explicit allowlist that includes the Capacitor origins.
- ☑️ **Helmet** headers include a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`), HSTS and nosniff.
- ✅ **QR codes** use 12-character codes drawn from 32 unambiguous characters (60 bits), looked up by SHA-256 hash. They expire, can be revoked, and only let someone *request* to join. They contain no credentials.

## Sensitive data exposure
- ✅ Public student views never include emails, password hashes, tokens or internal flags. Only a verified user's GitHub username and profile URL are shown.
- ✅ Production 5xx responses hide internal messages and stack traces.
- ✅ **Secrets.** None are in the repository; a scan for API keys, tokens, private keys and credentialed URIs found nothing. `.gitignore` and `.dockerignore` exclude `.env*`, service accounts, `google-services.json` and keystores. Only `VITE_*` values reach the client bundle.

## LLM safety
- ✅ **No data access or actions.** The model only gets read-only tools scoped to the current user, and cannot write anything or send invitations.
- ✅ **Prompt-injection defence.** The system prompt marks tool data as untrusted, and repository content never reaches the model.
- ✅ **Output checks.** Results are schema-validated, and invented candidate IDs are dropped.
- ✅ **Limits** on tool calls, time and response size.

## Performance
- ✅ **Pagination.** Every list endpoint is paginated (limit ≤ 50) and indexed. Student search is a **single aggregation** (profile match → user join → analytics join, with a projection).
- ✅ **Cached GitHub analysis.** It runs asynchronously, and AI and ranking requests read the cache instead of calling GitHub.
- ✅ **GitHub request controls:** bounded concurrency (4 repos at once, 2 users at once), timeouts, retries and rate-limit detection.
- ☑️ **Frontend:**
  - vendor chunk splitting (react / ui / capacitor);
  - debounced search;
  - skeleton loading states;
  - an IndexedDB cache so screens open instantly offline;
  - unread-count polling every 60 seconds instead of on every render.

## Scalability path
| Now (hackathon) | Next step |
|---|---|
| One API instance on Cloud Run with MongoDB Atlas M0 | 🔜 Scale Cloud Run horizontally. The API is stateless: sessions live in MongoDB and the token or cookie can be validated by any instance. |
| In-process GitHub analysis queue | 🔜 Move to Cloud Tasks / BullMQ with a worker service, so the queue survives restarts across instances |
| In-memory rate limiter | 🔜 Use a Redis-backed store (`rate-limit-redis`) shared by all instances |
| Regex name search | 🔜 Atlas Search for full-text and fuzzy matching |
| Notifications polled every 60 seconds | 🔜 Server-sent events or WebSockets, with FCM already covering mobile |
| Atlas M0 | 🔜 A dedicated tier with replica-set transactions, if cross-document invariants grow |
