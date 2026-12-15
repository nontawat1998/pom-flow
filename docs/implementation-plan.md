# Implementation checkpoints

The static client, authentication, organizations, document engine, approval workflows, PDFs, payments, stock ledger, attendance and payroll have local implementations. See [architecture](architecture.md), [runtime constraints](deployment.md) and [schema verification](database.md). Local checks do not certify any deployed environment.

## P1 verification

1. Run lint, typecheck, tests and build from the workspace root. Exercise document operations, tenant denial, manager checks and payment reversal against isolated fixtures.
2. Reload a document fragment and use Back and Forward. Check an invalid section and an unauthorized section. Verify static entry pages still work without rewrites.
3. Rehearse encrypted restore into an empty disposable database. Compare data and file contents, reject corruption and exercise rollback on a failed upload.

## Historical Phase 1 design

Visual decisions come from supplied Master prompt sections 7–14 and approved image. Existing brand locks supersede alternate concepts or catalogue suggestions. No redesign exploration needed. Font: Inter, Noto Sans Thai, Noto Sans SC. Palette and radii exactly follow supplied tokens.

See [Phase 1 QA](qa-phase1.md) for the original visual handoff.
