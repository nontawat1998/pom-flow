# Phase 1 implementation plan

Scope: foundation, shared design system, unified shell, localized dashboard, permission-aware navigation. User authorized autonomous local implementation, dependency installs, local servers and browser QA. No external database connection, migration execution, authentication changes, deployment or pushes.

1. Bootstrap pnpm workspace with independently built static Next.js and Express applications.
2. Centralize document registry, permission evaluation, API contracts and Thai / English / Simplified Chinese labels.
3. Draft Drizzle foundation schema and generate migration artifacts without applying them.
4. Implement the approved lavender dashboard composition: joined 260px sidebar, four equal metric cards, monthly chart, distribution, documents and approvals.
5. Explicit reference-preview mode contains illustrative data. Live mode never falls back to demonstration numbers. Protected APIs fail closed until real authentication is implemented.
6. Verify lint, types, unit/API tests, static build and Chromium at 1440 / 1366 / 768 / 390. Compare screenshots with supplied reference; verify language persistence, permission filtering and responsive layout.

Deferred: authentication/organizations, master data, document engine, workflows, PDF and full live dashboard. Complete the Phase 1 evidence gate before subsequent phases. Database execution requires separate authorization and credentials.

Visual decisions come from supplied Master prompt sections 7–14 and approved image. Existing brand locks supersede alternate concepts or catalogue suggestions. No redesign exploration needed. Font: Inter, Noto Sans Thai, Noto Sans SC. Palette and radii exactly follow supplied tokens.

## Phase 1 handoff

Scoped UI gate: passed 60 browser probes at four widths. Next.js static build, Express health integration and strict types/lint passed. Draft database schemas and two generated SQL migrations exist; no database connection or SQL execution occurred. Backend business routes remain fail-closed. Full initial requirement for PostgreSQL-backed dashboard and authentication is still deferred under the explicitly approved local scope. See qa-phase1.md for evidence and limits.

## Session and tenant follow-up

Session API, organization creation/switching, server permission context, account UI and draft migration 0002 implemented locally. 17 unit/API tests pass with test doubles. Neon project is being prepared by the user; database connection, migration execution and real SQL/cookie integration verification are pending separate authorization. See authentication.md and neon-setup.md. Document Engine has not started.

## Authorized development database initialization — 2026-11-09

User confirmed development target and authorized connectivity checks and migration execution. Preflight public table count was zero. Applied 0000–0002; verified nine required public tables, three journal entries, session/membership readiness and the composite tenant-role constraint. No seed/account/business data was created. Next verification is real registration/session/organization API flows against PostgreSQL; Document Engine remains pending.

## Live draft engine and supplied logo — 2026-11-09

User authorized migration 0003 and separate development QA fixtures. Implemented live default session/organization workspace, real empty/list/detail/KPI/analytics queries and six draft types with precise totals, transactional numbering and idempotency. Applied migration 0003 after reordering its FK/index dependency; 12 public tables now exist. Unit/API tests: 21 passed. Real Neon/browser groups: 17 passed, including concurrency and four viewports. Provided logo is used across pages/mobile/favicon and a transparent cutout replaces its baked-in background. Workflow, PDF and draft editing remain future work. See document-engine.md.
