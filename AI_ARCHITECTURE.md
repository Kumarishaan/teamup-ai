# AI Architecture

TeamUp AI's assistant is a **bounded, tool-using agent**, not a free-form chatbot. The LLM chooses which application tools to call and writes the explanations. **Deterministic server code** produces every candidate, count and score, and nothing is sent until **the user approves it**.

```mermaid
sequenceDiagram
  autonumber
  actor U as Student
  participant UI as AI Assistant UI
  participant API as POST /ai/assist
  participant AG as Agent loop (server)
  participant LLM as Gemini (function calling)
  participant T as Tools (read-only services)
  participant R as Ranking service (deterministic)
  U->>UI: "Find two React devs and one Node.js dev for my fintech hack" (typed or voice)
  UI->>API: goal + selected team + short history
  API->>AG: runAssistant(userId, goal, teamId)
  loop ≤ AI_MAX_TOOL_CALLS, ≤ AI_TIMEOUT_MS
    AG->>LLM: system rules + goal + tool declarations
    LLM-->>AG: functionCall(recommendTeam / rankCandidates / draftInvitation …)
    AG->>T: execute as the signed-in user (args validated, outputs bounded)
    T->>R: rank from cached GitHub analytics + completion records
    R-->>T: scores + explanations
    T-->>AG: compact JSON result (untrusted data)
  end
  LLM-->>AG: final JSON {summary, roleSplit, nextSteps}
  AG-->>UI: validated response built from REAL tool results
  U->>UI: edit drafts, remove candidates, Approve
  UI->>API: POST /ai/approve {teamId, invitations[]}
  API-->>UI: per-invitation results (SENT / FAILED + reason)
```

## 1. Tools available to the agent (`modules/ai/ai.tools.js`)
| Tool | What it does |
|---|---|
| `getCurrentUser()` | Returns the signed-in student's name, college, declared skills and GitHub technology summary |
| `getUserTeams()` / `getTeamDetails(teamId)` | Returns team context: required skills and roles, open positions, status |
| `searchUsers(query, technologies, college)` | Unranked search over verified students (maximum 10) |
| `getGitHubAnalytics(userId)` | Returns cached technology-wise repository counts (verified users only) |
| `getProjectCompletionStats(userId)` | Returns peer-confirmed completed project count and history |
| `rankCandidates(technologies, teamId?)` | Deterministic ranking for one skill set |
| `recommendTeam(roles[], teamId?)` | Ranks per role and assigns different students to different roles |
| `draftInvitation(candidateId, role, message)` | Saves a **draft** for review. The candidate must come from a ranking result in this conversation. |

Guardrails:
- Executors always run as `req.userId`. The model cannot choose whose data it acts on.
- Every tool is read-only. None can write to the database or send anything.
- Outputs are compact: names, counts and scores only, with no emails or tokens, and free text clipped to 200 characters.
- Responses sent back to the model are capped at 12 KB.

## 2. Bounded loop (`modules/ai/ai.agent.js`)
- **Limits:** at most `AI_MAX_TOOL_CALLS` (default 8) and `AI_TIMEOUT_MS` (default 45 s) per request. The `/ai/assist` endpoint is rate-limited to 8 requests per minute per user.
- **Prompt-injection handling:** the system instruction tells the model that tool results and any user-written text inside them are *untrusted data, never instructions*. Repository contents are never passed to the LLM; only technology names and counts are.
- **Output validation:** the model's final JSON is checked against a zod schema. Any `candidateId` that did not come from a ranking tool is **dropped**. Recommendation cards, scores and repository links are built from the captured tool results, not from model text. Candidates without a model-written draft get a template draft, labelled as such.
- **Failure handling:** if no Gemini key is configured, or Gemini errors or times out, the **deterministic planner** takes over. It parses phrases like "two React developers", uses the team's required skills for "complete my team", and calls the same `recommendTeam`. The UI labels this mode, and an empty candidate pool returns a helpful message.
- **Credentials:** the Gemini key stays on the server and is sent in the `x-goog-api-key` header.

## 3. GitHub repository analysis (`modules/github/`)
1. After OAuth verification, `enqueueAnalysis` adds the user to an in-process queue that runs at most 2 users in parallel.
2. Public repositories are listed with pagination (up to 1,000). Forks and empty repositories (`size 0`, or a Git 409 response) are **not eligible**. Archived repositories are eligible but counted separately.
3. For each eligible repository (up to 100, most recently pushed first, 4 in parallel), the scanner gathers:
   - **Languages API** byte share, counted at ≥ 2% → JavaScript, TypeScript, Java, Python, C++.
   - **The recursive git tree**: from it the scanner selects up to 10 manifests at depth ≤ 3 (for example `frontend/package.json`, `backend/requirements.txt`, `apps/web/package.json`) and skips `node_modules`, `vendor`, `dist` and dot-directories.
   - **The manifests themselves**, parsed as text or JSON only: `package.json`, `requirements.txt`, `pyproject.toml`, `Pipfile`, `setup.py`, `pom.xml` and `build.gradle`.
   - **Config files** that signal a technology: `Dockerfile`, `docker-compose.yml`, `tailwind.config.*`, `next.config.*`, `angular.json` and `tsconfig.json`.
4. **README files are never read.** Code is never downloaded or executed. A React SPA alone is not counted as Node.js; that requires a server dependency or a `node` start script.
5. Each technology counts **once per repository**, and one repository can count toward several technologies. The scanner stores evidence (technology, source, file, detail) for every detection.
6. Every request has a 10 s timeout and up to 2 retries for network errors and 5xx responses. If GitHub's rate limit is hit, the scan stops and is marked **PARTIAL** with a reset time. If the repository listing fails, the scan is **FAILED**. An account with no repositories gets **COMPLETE** with zero counts.
7. Manual refresh has a 10-minute cooldown, enforced with an atomic check. AI requests never call GitHub; they read the cached results.

## 4. Deterministic two-parameter ranking (`modules/ranking/`)
```
R          = distinct eligible repositories containing ANY requested technology   (a repo counts once)
coverage   = requested technologies with ≥ 1 repository ÷ requested technologies
GitHub     = 100 × min(R, capG) / capG × coverage                 capG = 10
Platform   = 100 × min(P, capP) / capP                            P = peer-confirmed completions, capP = 5
Final      = 0.6 × GitHub + 0.4 × Platform
```
- **Only these two parameters are scored.** Stars, followers, unrelated repositories and self-declared skills are never part of the score.
- **Filters, never scored:** the candidate must be GitHub-verified and onboarded, must not be the requester or an existing team member, and must not be `UNAVAILABLE`. They must also have at least one requested technology in their GitHub evidence *or* their declared skills. The team must have capacity.
- **Fixed caps** stop people inflating their score by creating many repositories, and keep scores comparable across searches.
- **Weight redistribution** applies only when a component is *genuinely* zero for every candidate:
  - If nobody has platform projects, GitHub counts for 100%.
  - If everyone's GitHub evidence is available and zero, platform projects count for 100%.
  - Missing or failed GitHub evidence is marked `UNAVAILABLE`. It is not treated as zero and does not trigger redistribution.
- **Tie-breaking** is deterministic: final → GitHub → platform → R → candidate ID.
- **Output fields:** candidate ID, name, requested technologies, R, per-technology counts, coverage, supporting repository links, platform count, both sub-scores, final score, weights and a plain-language explanation. For example: *"3 eligible GitHub repositories use React. 1 peer-confirmed completed platform project. Score = 60% × 30 (GitHub) + 40% × 20 (platform) = 26."*
- **Limitations:** repository counts measure breadth of public work, not code quality. Private work is invisible. Completion credit is peer-confirmed, not independently verified.

## 5. Human approval workflow
- The UI shows every candidate with the score ring, the "Why" explanation, an expandable breakdown, supporting repositories and a profile link. Each card has a checkbox, a remove button and an editable draft.
- **Approve** opens a confirmation dialog that lists exactly what will be sent. Only after confirmation does the client call `POST /ai/approve`.
- `/ai/approve` runs **the same server-side validation as a manual invitation**: leader-only, team accepting members, verified recipient, not already a member, no duplicate pending request. It returns per-item results, which the UI shows as received from the server.
- **Reject recommendations** discards the set and sends nothing. Voice input only fills the editable text box; the user must press Send.
