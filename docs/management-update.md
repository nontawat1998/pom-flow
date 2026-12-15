# Management update — 2026-11-09

## Status

Code prepared; database activation is pending. The user explicitly chose not to run migration 0005. No database connection or real QA records were used during this update. Existing Neon data and credentials were not changed. Document operations in this revision require migration 0005 before use with Neon.

## Changes

- Login and registration have separate limits. Only failed sign-in attempts consume the login quota. Successful login/logout cycles no longer exhaust it; wrong-password attempts remain limited. Retry-After is exposed through CORS and shown as a countdown with a disabled submit button.
- Document review shows each configured step and its actual eligible noncreator approvers. Submit stays disabled when a workflow or candidate is missing. Candidate lookup checks exact user/role assignment and approval grants, rather than assuming every role called Approver matches the workflow.
- Settings workflow options use actual approval grants for the chosen type. Each step lists matching member emails. Submission still enforces no self approval transactionally. New candidate row locks coordinate with membership changes.
- Members: searchable directory, focused add and role-edit dialogs, initial-password status, protected Owner/Admin/self rules, membership removal with confirmation. Accounts and historical actors remain. Role changes/removal are blocked conservatively while any pending workflow version assigns that member or role.
- Documents: DELETE soft-deletes draft/cancelled documents only, with current edit permission and creator/Owner/Admin checks, revision locking and an audit event. Number, items and history remain; deleted documents disappear from list/detail/KPI and cannot be replayed via their old idempotency key. Pending/approved/completed/rejected records must follow their allowed lifecycle first.
- Issuer settings: legal name, address, tax ID, branch, phone and email. Owner/Admin configure them; newly created documents snapshot them. Later profile changes do not rewrite existing documents. Historical documents with no snapshot remain unchanged. PDF includes the snapshot.
- Layout: directory first, mobile member cards, separate settings destinations, candidate summaries, two-column desktop document review and stacked mobile review, separate PDF/history areas.

## Verification

PASS: lint, strict typecheck, workspace build/static export, 39 unit/API tests. Tests include 12 successful login/logout cycles with revoked old sessions, failed-login throttling, exact-role/noncreator readiness, issuer validation and deletion restrictions/revisions/ownership/audit.

PASS: local Chrome with mocked API at 375, 800 and 1280px. Twelve settings states (directory, add dialog, issuer form, workflow) plus document readiness were checked. Save/add/edit/delete requests were captured in memory; no real persistence claim is made. The countdown UI consumed a mocked 429 Retry-After and re-enabled on expiry. Axe reported zero violations in the tested settings states. Evidence lives in `.qa/management/` and must not be interpreted as Neon integration evidence.

PASS: an issuer PDF was generated from synthetic local data and rendered for visual review; no database was accessed.

Raw design audit reports are retained. Native checkbox/label hit areas and modal-cover heuristics need manual interpretation; the established Inter/lavender identity was deliberately preserved. The mark-check script was blocked by Windows temporary-directory cleanup permissions (WinError 5). Component pick check passed; two reference screenshots were recorded, then existing controls were retained without copying source code. References were recorded after the initial implementation, not treated as prior approval.

NOT RUN: migration 0005, live Neon profile/snapshot/soft-delete/membership integration, and testing against the user's existing account. User authorization for migration execution was explicitly withheld. No service owned by the user was stopped or restarted.
