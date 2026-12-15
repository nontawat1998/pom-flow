# Phase 1 QA — 2026-11-09

**Verdict: PASS for the scoped local preview UI.** This does not mark authentication, live data, database integration or the business document system complete.

Environment: built static export on http://127.0.0.1:3000 with Express at port 4000. Browser: installed Chrome 156.0.8078.81 through Playwright 1.65.0. Widths: 1440 (desktop), 1366, 768 and 390; viewport height 1000. Supplied image and Master prompt sections 7–14, 18, 23, 26 are the UI oracle. Each final check has an expected-state assertion and stored evidence in `.qa/phase1`.

## Results

| lane | PASS | FAIL | FLAKY | BLOCKED | NOT RUN | QUESTION | total |
|---|---|---|---|---|---|---|---|
| chaos | 8 | 0 | 0 | 0 | 0 | 0 | 8 |
| mimic | 52 | 0 | 0 | 0 | 0 | 0 | 52 |
| ALL | 60 | 0 | 0 | 0 | 0 | 0 | 60 |

Lint: PASS. Workspace TypeScript: PASS. Unit/API tests: 7 passed in 2 files. Production workspace build: PASS, Next.js static export generated. Compiled Express and Drizzle factories: imported successfully without a database connection. SQL migrations generated only, never executed. Browser results CSV validates and coverage gate reports COVERED. Guard: OK (12 monitored files).

## Checks

| Check | 1440 | 1366 | 768 | 390 |
|---|---|---|---|---|
| UI-001: Unified shell and four equal KPIs, one create action | PASS | PASS | PASS | PASS |
| UI-002: No outer overflow and aligned chart cards | PASS | PASS | PASS | PASS |
| LNG-001: English replaces Thai UI labels and persists | PASS | PASS | PASS | PASS |
| LNG-002: Chinese replaces English with a loaded CJK font | PASS | PASS | PASS | PASS |
| NAV-001: Sales role hides purchasing, approvals and settings | PASS | PASS | PASS | PASS |
| NAV-002: Purchasing role replaces sales permissions | PASS | PASS | PASS | PASS |
| DOC-001: Search correction and replacement open document preview | PASS | PASS | PASS | PASS |
| DOC-002: Create picker filters permitted types and labels deferred work | PASS | PASS | PASS | PASS |
| PREF-001: Expanded navigation state survives reload and replacement | PASS | PASS | PASS | PASS |
| MENU-001: Disabling a type updates nav, search and creation picker | PASS | PASS | PASS | PASS |
| DATA-001: Live mode contains no preview figures or document rows | PASS | PASS | PASS | PASS |
| CHART-001: Chart mode and date selection update dependent data | PASS | PASS | PASS | PASS |
| A11Y-001: Axe scans on dashboard and interactive dialog states; keyboard focus | PASS | PASS | PASS | PASS |
| NET-001: Failed health request has explicit offline state | PASS | PASS | PASS | PASS |
| INPUT-001: Extreme search input does not execute markup or crash | PASS | PASS | PASS | PASS |

Axe WCAG A/AA scans passed on the dashboard and profile, help, notifications, organization, search, document detail and create dialogs at each width, plus mobile/tablet navigation drawer. Keyboard checks covered dialog Escape and drawer focus return. This is not a claim of a full manual WCAG audit.

## Visual comparison

Screenshots were inspected directly at all four requested widths, including English and Chinese examples. Sidebar and content share a single bordered shell. Four KPIs have equal sizes within each viewport. Desktop analytics align. Approval content stays inside its card. No document-level horizontal overflow or clipped KPI amount was measured. Mobile documents are summaries with full visible monetary amounts. Typeface, spacing, lavender palette, cards and chart placement follow the reference.

Intentional differences from the image: one joined shell follows the written requirement; the avatar uses initials instead of an unavailable portrait; the preview badge identifies illustrative data; chart colors match their legend. This is a visual implementation, not a pixel-identical image reproduction.

Screenshots (local QA output, ignored by Git): [1440](../.qa/phase1/evidence/dashboard-1440.png), [1366](../.qa/phase1/evidence/dashboard-1366.png), [768](../.qa/phase1/evidence/dashboard-768.png), [390](../.qa/phase1/evidence/dashboard-390.png), [Chinese](../.qa/phase1/evidence/chinese-1440.png). Probe, JSON evidence, axe results and validated CSV are in `.qa/phase1`.

## Findings and fixes

The first browser pass recorded 50 PASS and 10 failing probes. Eight failures were probe errors: exact accessible-name matching omitted an approval badge, and SVG labels were queried in a Recharts group that does not own the rendered text. These were corrected and rechecked from fresh state. Two accessibility checks exposed accessible names overriding visible text; native text naming resolved them. Initial axe exploration also found a badge contrast ratio of 4.45 and an unlabeled compact search control; both were corrected. Mobile title wrapping, amount visibility and drawer keyboard behavior were improved during visual review. Final affected probes passed. No unresolved FAIL rows remain in the scoped UI checks.

The first API test attempt was blocked by sandbox EACCES on loopback; the same tests passed outside that restriction. The initial sandbox build stalled; the authorized build with subprocess permissions passed. These were environment failures, not product acceptance failures.

## Coverage limits and next phase

No external PostgreSQL connectivity, migration execution, seed data, authenticated session, actual tenant switching, persisted organization permissions, document CRUD, approval submission, financial calculation or PDF was tested or implemented. All are explicitly outside the approved local Phase 1 scope. No Firefox/WebKit, production deployment, load test, regulatory compliance, full manual screen-reader audit or browser-history routing was evaluated. Sections currently use local navigation state; reload returns to overview while retaining language and group preferences.

Next: authorize Phase 2 authentication and organization implementation, then review/authorize database connection and migrations against the intended development database. Once tenant isolation and backend permissions are verified, proceed to master data and document engine vertical slices. Do not attach real business data to this preview.
