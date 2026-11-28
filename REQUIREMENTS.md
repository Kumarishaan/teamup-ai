# TeamUp AI: Product Requirements

TeamUp AI is a hybrid mobile and web app built for the Microland 24-hour hackathon (challenge scenario: *Team Builder + Skill Match with an Agentic AI concierge*). Students use it to find existing teams, create teams for hackathons and projects, and search for other students. An Agentic AI assistant recommends teammates using verified evidence.

> Status of each requirement is tracked in [TASKS.md](TASKS.md). This file defines **what** must be built.

---

## 1. Scope rules (non-negotiable)

| Rule | Detail |
|---|---|
| Single account type | There is one account type: **User/Student**. There is no organization module, organization registration, organization dashboard, organization role or role selection. |
| No marketplace | There are no separate hackathon marketplace pages and no organization-owned opportunity records. Teams themselves are the opportunities. |
| Evidence over claims | A GitHub URL that a user submits does **not** prove ownership. Ownership is proven only by GitHub OAuth. |
| Human in the loop | The AI never sends, creates or modifies anything on its own. The user explicitly approves every action. |
| No fabricated data | Scores, candidates, skills and project counts come from real database records. The LLM never invents or calculates scores. |
| No secrets in client | GitHub secrets, OAuth tokens, the Gemini key and Firebase credentials stay on the backend. |

## 2. Microland challenge requirements (source of truth)

- **Hybrid architecture:** a native shell with WebView screens (Capacitor + React).
- **Required native features:** profile, light/dark theme, biometric login, offline cache, push notifications.
- **Web layer:** core workflows, forms, search/filter and dashboards rendered through the web layer.
- **Agentic AI (bounded):** takes a goal plus context and completes 1–2 tasks using app tools (match, recommend, draft, summarize).
- **Trust & control:** the AI shows *why*, and the user approves before any action (message, send, book).
- **Scenario-specific:** biometric login, profile, **QR to join a team** (native); feed, filters and project pages (web).
- **Ultimate outcome:** an Android app, a user interaction page, backend and database integration, coverage of every feature in the chosen use case, and **voice input on mobile**.
- **Demo outcome:** 2–3 key flows, 1 native capability and 1 AI workflow working end-to-end.
- **Deliverables (30-minute demo):** team intro, application and database architecture diagram, live mobile and web demo, and how performance, scalability and security are handled.
- **Repository:** the code is checked into a public GitHub repo.

## 3. Technology stack

React.js (Vite), Tailwind CSS, shadcn/ui · Node.js, Express.js · MongoDB, Mongoose · JWT, bcrypt · GitHub OAuth, GitHub REST API · Gemini API with function calling · Capacitor.js (Android) · Firebase Cloud Messaging.

## 4. Information architecture

**Main dashboard: exactly four primary entry points**
1. Join a Team
2. Create a Team
3. Search Users
4. AI Assistant

**Supporting modules:** My Teams, Invitations & Requests, Notifications, User Profile & Settings, GitHub Analytics, Project Completion, QR joining.

**Navigation:** a desktop sidebar and a mobile bottom navigation bar (Home, My Teams, Invitations, Notifications, Profile).

## 5. Functional requirements

### 5.1 Authentication (Phase 3)
- Registration collects full name, email, password, confirm password, college and a **mandatory GitHub profile URL**.
- Login, logout, session management and a current-user endpoint.
- Passwords are hashed with bcrypt and sessions use JWT. Session handling must be secure on both web and mobile.
- Duplicate emails are rejected, inputs are validated and auth endpoints are rate-limited. Errors use a consistent format.
- Newly registered users must finish GitHub verification before they can use team discovery or creation.
- Frontend: landing page, login and signup pages, auth context, protected routes, password visibility toggle, validation, and loading/error states.

### 5.2 GitHub OAuth ownership verification (Phase 4)
- Validate the submitted GitHub URL and extract the username safely.
- OAuth authorize and callback routes, protected by a `state` parameter (and PKCE where supported).
- Fetch the authenticated identity from the official GitHub API and compare it with the URL submitted at registration.
- Store the stable GitHub account ID, username, profile URL and verification status. One GitHub account can be linked to only one platform user.
- Users can never set their verification status manually. Use minimal scopes with no private repository access. Tokens are never exposed to the frontend or the LLM.
- UI: a "Verify with GitHub" button; pending, verified, failed and mismatch states; a verified badge; then a redirect to onboarding.
- Must work in web browsers and in Capacitor Android (external browser plus a secure callback).

### 5.3 GitHub repository analysis (Phase 5)
- Fetch all public repositories with pagination and store the total count.
- Forks and empty repositories are excluded from the eligible count. Archived repositories are tracked separately.
- Detect languages with the GitHub Languages API.
- Detect technologies from manifests and config files (`package.json`, `requirements.txt`, `pyproject.toml`, `pom.xml`, `build.gradle`, `Dockerfile`, etc.), including common nested monorepo directories.
- Supported technologies: JavaScript, TypeScript, Java, Python, C++, React, Next.js, Angular, Vue, Node.js, Express.js, MongoDB, PostgreSQL, MySQL, Spring Boot, Django, Flask, FastAPI, TensorFlow, PyTorch, Docker, Tailwind CSS.
- A README mention alone never counts as evidence. Each technology counts once per repository, and one repository can count toward several technologies. The system stores evidence and repository URLs.
- Aggregates: total public repos, eligible repos, per-technology counts, and a repository-to-technology map.
- Analysis runs asynchronously after verification and results are cached in MongoDB. The scanner uses bounded concurrency, timeouts, retries and rate-limit handling, and manual refresh is rate-limited.
- Each scan is marked complete, partial, failed or empty. Repository code is never downloaded or executed.
- UI: verification status, counts, technology breakdown, supporting repos, scan progress, last sync time and a refresh control.

### 5.4 Profile and dashboard (Phase 6)
- Onboarding fields: full name, profile image, college, bio, self-declared skills, interests, availability and portfolio links.
- Verified GitHub analytics are displayed **separately** from self-declared skills.
- The dashboard has four primary entry points and shows real stats: active teams, pending invitations and completed platform projects.
- Design system: light/dark modes with a persistent preference, skeleton loading states, empty and error states, accessible controls, and support for both desktop browsers and mobile WebViews.

### 5.5 Create a Team (Phase 7)
- Fields: team name, type (HACKATHON | PROJECT), hackathon/project name, description, required technologies, required roles, maximum size, availability requirements, deadline and an optional external link.
- Any verified user can create a team. The creator becomes the leader and first member.
- APIs: create, get details, list my teams, update, open/close recruitment, manage roles and cancel. Only the leader can manage a team, and the backend validates size, deadline and permissions.
- New recruiting teams appear in Join a Team automatically.

### 5.6 Join a Team (Phase 8)
- Discovery shows teams created by other users and supports name search, type filters, technology filters, recruitment status, available positions and pagination.
- Each card shows name, event/project, description, leader, technologies, roles, members, max size, open positions, deadline and status.
- The team details page shows the leader's profile, the members and the required skills.
- "Request to Join" accepts an optional message. Only the leader's approval adds a member.
- The backend blocks duplicate requests, full teams, closed teams and requests from existing members.

### 5.7 Search Users (Phase 9)
- Users can search by name, GitHub username, declared skills or GitHub-detected technologies, and filter by college, availability and interests, with pagination.
- Each card shows name, avatar, college, bio summary, skills, verification badge, detected technologies, per-technology repo counts, eligible project total, completed platform projects and availability.
- The profile page shows repository evidence and platform project history.
- A leader can invite a student to one of the teams they lead.
- The current user is excluded from results. Emails, credentials and tokens are never exposed. Queries are indexed.

### 5.8 Invitations, join requests, My Teams, notifications (Phase 10)
- Two request types: INVITATION (leader to student) and JOIN_REQUEST (student to team), each with the states PENDING, ACCEPTED, REJECTED and CANCELLED.
- Users can send, view incoming and outgoing requests, accept, reject and cancel. Leaders can assign roles, members can leave, and leaders can remove members and manage recruitment.
- Membership changes are **atomic**. The system prevents duplicate memberships, duplicate active invitations, unauthorized approvals, capacity violations, and race conditions from concurrent acceptances.
- My Teams lists teams I lead and teams I joined, with members, roles, recruitment status and lifecycle status.
- In-app notifications cover invitations, requests, acceptances, rejections and membership changes, with an unread count and mark-as-read. The notification service is designed to plug into FCM later.

### 5.9 Peer-confirmed project completion (Phase 11)
- Lifecycle: RECRUITING → IN_PROGRESS → COMPLETION_PENDING → COMPLETED (or CANCELLED).
- Workflow:
  1. The leader starts the project.
  2. The leader submits completion with a description, GitHub repo URL and an optional demo URL.
  3. The system stores an immutable member snapshot.
  4. Every participating non-leader member must confirm, and at least one independent confirmation is required.
  5. The project becomes COMPLETED and each eligible member earns one credit.
- Solo projects earn no credit. Members can reject or dispute a submission. Pending, disputed and cancelled projects earn no credit, and a user can earn credit only once per team.
- Approval is atomic and idempotent and keeps an audit trail. Users cannot edit their counts.
- The UI labels these records as **"peer-confirmed completion"**, never as independently verified success.

### 5.10 Deterministic candidate ranking (Phase 12)
- **Exactly two scoring parameters:** the relevant GitHub project count (default weight 60%) and completed peer-confirmed platform projects (default weight 40%).
- The score does **not** use stars, followers, unrelated repositories or self-declared experience.
- Availability, skill eligibility, existing membership and capacity act as **filters only**.
- Technology aliases are normalized (for example React.js and ReactJS). When several technologies are requested, the score reflects technology coverage and each repository counts only once. Different roles can be matched separately.
- Both components are normalized to 0–100 against fixed, configurable caps. `FinalScore = 0.6 × GitHub + 0.4 × Platform`. If a component is zero for **every** eligible candidate, its weight shifts to the other component.
- Unavailable or incomplete GitHub evidence is treated differently from a genuine zero.
- Output fields: candidate ID, name, requested technologies, relevant repo count, supporting links, platform count, both sub-scores, the final score and an explanation. Sorting is deterministic, including tie-breaking.
- The LLM never calculates scores.

### 5.11 Agentic AI assistant (Phases 13–14)
- Gemini function calling runs on the server. Tools: `getCurrentUser`, `getUserTeams`, `getTeamDetails`, `searchUsers`, `getGitHubAnalytics`, `getProjectCompletionStats`, `rankCandidates`, `recommendTeam`, `draftInvitation`.
- Workflow: understand the goal → extract technologies, roles, size and constraints → fetch team context → find eligible candidates → rank them deterministically → recommend a candidate per role → explain each choice → draft intro messages → suggest a role split and next steps.
- Limits: a maximum number of tool calls, execution time and response size, with 1–2 meaningful tasks per interaction. The assistant returns structured, schema-validated output.
- Repository and user content is treated as untrusted data, never as instructions. The AI has no unrestricted database access and cannot perform autonomous writes.
- A separate authenticated **approval endpoint** sends invitations only after explicit user approval and server-side validation.
- Failure handling: graceful messages when Gemini is unavailable or there are no candidates.
- UI: a chat interface, text input, a mic button, suggested prompts, tool-progress indicators and team selection. Candidate cards show the avatar, verification badge, role, repo count, platform count, score, explanation and repo links, with an expandable breakdown.
- Users can edit drafts, remove candidates, approve selected candidates or reject the whole set. Results always reflect the actual backend execution.

### 5.12 Hybrid Android app (Phase 15)
- Capacitor wraps the same React build, and the web app still works on its own.
- Android setup covers the app ID and name, the `dist` web directory, permissions, environment-specific API URLs and WebView routing.
- Platform detection and native-service abstractions must not break the browser build.
- Mobile sessions are stored securely. GitHub OAuth runs in an external browser with a secure deep-link callback.

### 5.13 Biometric login and offline cache (Phase 16)
- Users can opt in to biometric login after a normal login. Biometrics unlock an existing session stored in secure device storage. **Passwords are never stored.** If the session has expired, the app falls back to normal login.
- The app handles unsupported devices, cancelled prompts and authentication failures.
- An IndexedDB offline cache holds team listings, profiles, GitHub analytics and My Teams. The UI shows an offline badge and the last sync time, and labels cached data clearly as cached. Supported screens are read-only offline.
- Network actions never report false success while offline. The cache refreshes when the connection returns and is cleared on logout.

### 5.14 Push notifications (Phase 17)
- FCM covers invitations, join requests, accept/reject outcomes, completion confirmation requests and completed projects.
- The app requests permission, registers tokens securely and supports multiple devices, token refresh and cleanup of invalid tokens.
- Notifications are sent with the Firebase Admin SDK on the server, avoid duplicate delivery, and open the right screen when tapped. Tokens are revoked on logout. In-app notifications remain in place.

### 5.15 Native voice input (Phase 18)
- Speech recognition fills the editable prompt field. The user reviews the text and submits it explicitly, so voice input never triggers an action directly.
- The app requests permissions and handles denial, unsupported devices, cancellation and errors. A browser fallback uses the Web Speech API, and text input is always available.

### 5.16 QR team joining (Phase 19)
- The backend generates a cryptographically secure join token per team, with expiry and revocation. Leaders can view and regenerate the QR code.
- Native scanning requests camera permission. The backend validates the token, and the app shows the team before the user confirms a join request. The leader still has to approve.
- The system rejects expired, revoked, malformed and unauthorized tokens, and blocks duplicate requests and memberships. Capacity and recruitment status apply. QR codes contain no credentials.
- Web fallback: a join URL or a manually entered code.

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Security | bcrypt, JWT, Helmet, a CORS allowlist, rate limiting, input validation, ownership checks on every mutation, no secrets in the repo or client, and defenses against prompt injection |
| Performance | indexed queries, pagination everywhere, cached GitHub analytics, bounded concurrency, and limits on AI tool calls |
| Reliability | atomic and idempotent membership and completion operations, plus graceful degradation when external APIs fail |
| Accessibility | semantic HTML, keyboard access, visible focus, AA contrast in both themes |
| Portability | one React codebase for web and Android, with native features behind abstractions |
| Honesty | documentation and reports never claim untested functionality works |

## 7. Development phases

| # | Phase | # | Phase |
|---|---|---|---|
| 1 | Project initialization | 13 | AI agent and tool calling |
| 2 | Database models + seed | 14 | AI assistant UI |
| 3 | Signup, login, auth | 15 | Capacitor integration |
| 4 | GitHub OAuth verification | 16 | Biometric login + offline cache |
| 5 | GitHub skill analysis | 17 | Push notifications |
| 6 | UI foundation, profile, dashboard | 18 | Native voice input |
| 7 | Create a Team | 19 | QR team joining |
| 8 | Join a Team | 20 | UI/UX polish |
| 9 | Search Users | 21 | Full testing + TEST_REPORT.md |
| 10 | Invitations, requests, My Teams | 22 | Deployment preparation |
| 11 | Peer-confirmed completion | 23 | Architecture docs + demo script |
| 12 | Deterministic ranking | | |
