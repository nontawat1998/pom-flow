# Session and tenant foundation

Implemented locally, pending real PostgreSQL verification: email/password register and login, Argon2id hashing, opaque 32-byte session tokens, SHA-256 token hashes stored in PostgreSQL, absolute 8-hour expiry and logout revocation. Development cookies are HttpOnly/SameSite=Lax; production uses Secure host-only __Host-pom_session cookies. No auth token is stored in browser localStorage. Sessions are issued afresh on login.

Mutating APIs require the exact WEB_ORIGIN and JSON. Authenticated mutations additionally require x-csrf-token obtained from /api/v1/auth/session; it is derived from the high-entropy session token and checked with a constant-time comparison. Session responses are no-store. Login/register have a per-process, per-IP rate limiter. Passwords, tokens and connection strings are not logged.

The API derives user identity from the session cookie, verifies membership for every tenant request, and reloads current feature flags and grants. Browser role headers cannot grant access. Organization creation and switching use transactions and lock/re-check the persisted session. Creation atomically writes organization, owner role, membership, grants, feature flags and an audit event. Login/register/logout also write audit events. Client-supplied organization IDs are always checked against membership.

`/account/` supports three UI languages, sign-in, registration, organization creation, selecting an organization and logout. Dashboard live navigation reads the server session context; preview role selectors do not affect server authority. Missing database configuration is explicit and disables unavailable account actions.

## API

- POST /api/v1/auth/register — email/password, 12–128 characters for new passwords
- POST /api/v1/auth/login — email/password
- GET /api/v1/auth/session — safe identity, memberships, active organization, CSRF and expiry
- POST /api/v1/auth/logout — CSRF, revokes session and clears cookie
- POST /api/v1/organizations — CSRF, name 2–120 characters
- POST /api/v1/organizations/:organizationId/switch — CSRF and membership
- GET /api/v1/organizations/:organizationId/context — membership-checked context
- GET /api/v1/organizations/:organizationId/dashboard — membership and dashboard:view; explicitly reports not_implemented, never fixture metrics

## Evidence and limits

17 unit/API tests pass, including real Argon2id, cookie attributes, invalid credentials, Origin/CSRF rejection, expiry, revocation, cross-tenant IDOR/switch attempts, changed grants and rate limits. These tests inject an in-memory test store; they do not prove SQL transaction behavior, constraints or Neon connectivity. Production code has no in-memory fallback. Migrations 0000–0002 were applied to the user-authorized development database on 2026-11-09, and read-only checks confirmed all nine tables and the tenant-role constraint. Real API transactions against PostgreSQL still need integration verification.

Before real pilot use: run actual PostgreSQL integration and browser cookie/CORS tests, test two users and organizations, verify rollback/backup and session cleanup, and configure production origins/cookies. Cross-site hosting needs HTTPS and SameSite=None (set SESSION_COOKIE_SAMESITE=none with NODE_ENV=production); browser third-party-cookie policies may still block it, so same-site frontend/API domains are preferred. Proxy trust is not enabled; any future change requires a reviewed trusted proxy configuration. In-memory rate limiting is single-process only.

Email verification, password reset, invitations, member/role management, password-change session revocation, tenant record repositories, persisted menu configuration and audit administration remain outstanding. No security, availability, tax or production-readiness certification is claimed. Complete these vertical slices alongside the Document Engine requirements before handling real sensitive business documents.

References: [OWASP sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [OWASP CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

Frontend checks: 16 UI contract checks passed at 1440, 1366, 768 and 390px, including language replacement, layout overflow, sign-in/create organization/logout client requests, session-specific CSRF header and missing-database messaging. Axe scans passed for logged-out and organization states at each size. API responses were intercepted fixtures for this browser run; this is not live end-to-end database evidence. Browser screenshots were inspected at desktop and mobile. Lint, workspace types and static/Express builds passed. Local test server was stopped.

## Live integration follow-up — 2026-11-09

The document-engine QA run now verifies actual registration, login, session-cookie persistence, organization creation/selection and cross-tenant authorization against the authorized Neon development database. This supersedes the earlier pending-connectivity status for those paths. Unit-only checks for expiry and grant-revocation scenarios remain separate evidence; no production certification is implied. See document-engine.md.
