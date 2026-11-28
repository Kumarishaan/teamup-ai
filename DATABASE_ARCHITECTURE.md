# Database Architecture (MongoDB + Mongoose)

The models live in `backend/src/models/`. Every collection has timestamps. Synthetic demo records are flagged with `isSynthetic: true` or `dataSource: 'SYNTHETIC'`.

```mermaid
erDiagram
  USER ||--|| STUDENT_PROFILE : "has (1:1)"
  USER ||--o| GITHUB_ANALYTICS : "verified evidence (1:1)"
  USER ||--o{ SESSION : "login sessions"
  USER ||--o{ DEVICE_TOKEN : "push devices"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ TEAM : "leads"
  TEAM }o--o{ USER : "members[] (user, role)"
  TEAM ||--o{ INVITATION : "invitations & join requests"
  USER ||--o{ INVITATION : "sender / receiver / applicant"
  TEAM ||--o| PROJECT_COMPLETION : "one record per team"
  PROJECT_COMPLETION }o--o{ USER : "memberSnapshot · confirmations · creditedUsers"
  TEAM ||--o{ JOIN_TOKEN : "QR invite codes"
  USER ||--o{ OAUTH_STATE : "pending GitHub OAuth"
```

## Models
| Model | Key fields | Important constraints and indexes |
|---|---|---|
| **User** | email, passwordHash (`select:false`), status, `github{submittedUrl, submittedUsername, accountId, username, profileUrl, avatarUrl, verificationStatus, verifiedAt}`, isSynthetic | `email` unique. `github.accountId` **unique, partial** (only when set), so a GitHub account links to at most one user. Indexed on `github.username` and `github.verificationStatus`. Only the OAuth callback writes the verification fields. |
| **StudentProfile** | user, fullName, profileImage, college, bio, skills[], interests[], availability{status, commitment, hoursPerWeek}, portfolioLinks[], onboardingCompleted, **completedProjectsCount** (server cache) | `user` unique. Indexes on fullName, college, skills, interests and availability.status. No endpoint can write the cache. |
| **GitHubAnalytics** | user, totals (public, eligible, fork, empty, archived, analyzed), `technologies[]`, `technologyCounts[{technology, count, repositories[]}]`, `repositories[{…, eligible, technologies, evidence[]}]`, scanStatus, scanProgress, scanNotes, lastSyncedAt, lastManualRefreshAt, rateLimitResetAt, dataSource | `user` unique. `technologies` is indexed for search and ranking. scanStatus is one of `NEVER / QUEUED / RUNNING / COMPLETE / PARTIAL / FAILED`. |
| **Team** | name, type (HACKATHON / PROJECT), eventName, description, leader, `members[{user, role, joinedAt}]`, **memberCount**, requiredSkills[], requiredRoles[], maxSize (2–10), availabilityRequirement, deadline, externalLink, recruitmentStatus, lifecycleStatus | Indexes: `{leader, createdAt}`, `members.user`, `{recruitmentStatus, lifecycleStatus, createdAt}`, `requiredSkills`, `type`, and a text index. `memberCount` mirrors `members.length` and changes in the **same atomic update**. |
| **Invitation** | team, sender, receiver, **applicant** (the student who would join), type (INVITATION / JOIN_REQUEST), message, proposedRole, status, source (DIRECT / AI_ASSISTANT / QR_CODE), respondedAt | **Unique partial index on `{team, applicant}` where `status = PENDING`**, so only one active invitation or request exists per student per team in either direction. Indexes on `{receiver, status, createdAt}` and `{sender, status, createdAt}`. |
| **ProjectCompletion** | team, teamName, submittedBy, `memberSnapshot[{user, fullName, role, isLeader}]`, repositoryUrl, demoUrl, description, `confirmations[{user, decision, comment, at}]`, status, attempt, **creditedUsers[]**, `auditLog[]`, submittedAt, completedAt | `team` **unique**, so there are no duplicate completion records and credit can be given only once per user per team. Indexed on `{creditedUsers, status}` and `{memberSnapshot.user, status}`. |
| **Notification** | recipient, type, title, message, entityType, entityId, link, isRead, readAt, **dedupeKey**, pushStatus | `{recipient, isRead, createdAt}`. A unique partial index on `{recipient, dedupeKey}` stops duplicate notifications and pushes for the same event. |
| **DeviceToken** | user, token, platform, session, lastActiveAt | `token` unique. Indexed on `user` and `session`, so logout removes that session's devices. |
| **Session** | user, jti, platform, expiresAt, revokedAt | `jti` unique. A **TTL index** on `expiresAt` removes expired sessions automatically. |
| **OAuthState** | stateHash, user, codeVerifier (`select:false`), platform, usedAt, expiresAt | `stateHash` unique. A TTL index expires it after 10 minutes, and it can be used once. |
| **JoinToken** | team, tokenHash (SHA-256), code (`select:false`), createdBy, expiresAt, revokedAt, useCount | `tokenHash` unique. Indexed on `{team, revokedAt}`. Regenerating a code revokes earlier ones. |

## Integrity rules
- **Capacity and duplicate membership.** A member is added with one conditional `findOneAndUpdate`: the user must not already be a member, the team must still accept members, and `memberCount < maxSize` (checked with `$expr`). The update pushes the member and increments `memberCount`. MongoDB applies single-document updates atomically, so concurrent acceptances can never overfill a team. This is covered by a concurrency test.
- **Request claiming.** Accepting or rejecting first moves the invitation `PENDING → ACCEPTED` atomically. If the team filled up in the meantime, the claim rolls back to `PENDING`.
- **Completion credit.** The `PENDING → COMPLETED` transition is conditional on the current `attempt`, so it can succeed only once. `completedProjectsCount` is then recomputed from `ProjectCompletion.creditedUsers`, which makes the step idempotent. Ranking reads the authoritative aggregation, not the cache.
- **Roster freeze.** Members cannot leave or be removed while completion is pending or after the project is completed.
- **Synthetic data.** The seed uses `.invalid` emails and URLs and **negative** GitHub account IDs, so its records can never collide with real accounts. `removeDemoData()` deletes only synthetic records.
