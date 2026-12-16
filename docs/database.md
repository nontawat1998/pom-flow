# Database version and verification

The [Drizzle journal](../packages/db/migrations/meta/_journal.json) is the canonical ordered list of expected migrations. Each tag identifies its SQL file. Preserve the original bytes of applied migrations. [schema.ts](../packages/db/src/schema.ts) defines application models. The presence of a migration file says nothing about an environment's applied version.

For an explicitly authorized target, `pnpm db:check` compares persisted timestamps and hashes against the journal and checks the full public table inventory. The command exits nonzero on failure. An unexpected schema needs investigation. This check does not compare every column, index or constraint. The API uses the same check for [readiness](deployment.md). Never run migration or restore as a readiness probe.

Migration `0011` adds `attendance_shifts` and `payroll_periods`. Migration `0012_p5_operations` adds `work_events` for personal requests and organization holidays, and `warehouses` for organization-specific thresholds. Inventory is calculated from movements and the warehouse on the source document. Both new tables are included in encrypted backups. Sessions are excluded. See [restore procedure](backup-restore.md).

## Historical environment records

The following counts describe only the dates indicated. See also [the 0005–0007 record](neon-migration-0005-0007.md).

## Development initialization — 2026-11-09

The user explicitly confirmed the target is a development database and authorized connection checks and execution of the three existing migrations. Both pooled and direct connections succeeded. The preflight found zero existing public tables. Migrations 0000, 0001 and 0002 applied successfully.

Post-migration read-only verification confirmed exactly nine public tables: users, organizations, roles, organization_members, role_permissions, organization_features, user_preferences, sessions and audit_logs. The Drizzle journal contains three applied migrations. The composite membership-to-role foreign key includes organization_id and role_id, preventing a membership from referencing a role in another organization. `pnpm.cmd db:check` returned reachable=1, sessions_ready=true, membership_ready=true.

No accounts, organizations, seed fixtures or business documents were inserted during this initialization. Real API registration/login/organization transaction flows against PostgreSQL remain unverified; existing unit/API tests use an injected test store. No production readiness is inferred from successful schema checks.

## Connection and migration behavior

`createDatabase(url)` creates a Neon WebSocket Pool with Drizzle and supports transactions. DATABASE_URL is the pooled runtime URL; DIRECT_DATABASE_URL is the direct URL used by the explicit migration command. Both live only in ignored backend environment configuration. Neither URL is logged.

`pnpm.cmd db:generate` generates SQL without connecting. `pnpm.cmd db:migrate` explicitly applies pending journal entries; it does not run on API startup. Review each future migration and its rollback/recovery approach against its target before execution. Destructive automated rollback is not provided.

Document, invitation and other schemas are introduced with their implemented vertical slices. Primary IDs currently use PostgreSQL random UUIDs. Migration and connection verification evidence is stored locally in `.qa/database-migration-result.json` without credentials.

## Document schema follow-up — 2026-11-09

Migration 0003 was separately authorized and applied, adding documents, document_items and document_sequences. Final verification reports 12 public tables and 4 applied migrations. Real API transactions, concurrent numbering/idempotency and browser persistence were verified using authorized, separate QA tenants; see document-engine.md.
