# POM Flow

Smart Documents. Seamless Workflow. — Pomeranian Labs

The default workspace now uses real authenticated organization data. There is no demo-data fallback. Empty organizations show zero KPIs and empty tables/charts. Users sign in at `/account/`. A single membership opens automatically. Only configured platform owners provision organizations.

## Database and operations

The [Drizzle journal](packages/db/migrations/meta/_journal.json) defines the expected history through 0011, including attendance and payroll. Check applied state separately for each authorized environment using the [database guide](docs/database.md). See [runtime checks](docs/deployment.md), [backup and restore](docs/backup-restore.md) and [navigation](docs/architecture.md).

## Run locally

Node 22.19+ and pnpm 10.28.2. Backend credentials belong in `apps/api/.env`; public API base URL belongs in `apps/web/.env.local`. See [Neon setup](docs/neon-setup.md). Never commit credentials.

```powershell
cd D:\pom-flow
$env:Path = "D:\pom-flow\.tools\node_modules\.bin;$env:Path"
pnpm.cmd install --frozen-lockfile
pnpm.cmd --filter @pom/db build
pnpm.cmd dev
```

Web: http://127.0.0.1:3000. API: http://127.0.0.1:4000. Check ports first and stop only your own processes with Ctrl+C. PowerShell users can call pnpm.cmd to avoid execution-policy blocking the .ps1 shim.

```powershell
pnpm.cmd verify # lint, typecheck, tests, build and output checks
pnpm.cmd qa:load # isolated document pagination benchmark
```

The [CI workflow](.github/workflows/ci.yml) runs the same checks for pull requests targeting main and pushes to main. It uses disposable PGlite fixtures. See [delivery checks](docs/deployment.md) for the local procedure.

Run database operations separately with target-specific authorization.

See [P4 verification](docs/p4-verification.md) for the development scenarios, load profile and measurement limits.

```powershell
pnpm.cmd db:generate # SQL generation only
pnpm.cmd db:check    # explicit read-only connectivity/schema check
pnpm.cmd db:migrate # writes pending migrations; authorized target only
```

Next.js exports `apps/web/out`; Express builds independently. No automated deployment is configured. Migration commands are never startup hooks.

## Current functionality

Session cookies, Argon2id, CSRF, login rate limiting, organization creation/switching and backend membership/grant checks. The document engine covers QTN, SO, DN, BN, INV, REC, PR, RFQ, PO, GRN, BILL, PV, TAX, CN, DBN, WHT, AR and CON. It includes master-data snapshots, date/terms validation, exact decimal totals, partial conversion reservations, transactional numbering, idempotency, search/pagination, analytics and empty states. Thai/English/Simplified Chinese labels share centralized dictionaries. The supplied logo remains in navigation, account page, mobile header and favicon.

Draft editing with revision checks, sequential versioned approvals, assigned approval inbox, history, cancellation, and authenticated A4 PDF export in three languages are implemented. Owner/Admin can provision members without email, assign business roles and require first-login password changes. See [workflows](docs/workflows.md) and [permissions](docs/permissions.md).

Attendance supports personal shifts. Managers can calculate and confirm monthly payroll with monthly, daily or hourly rates, overtime and deductions.

## Business operations and limits

Customer/supplier/catalog administration, custom business roles, member suspension/reactivation, organization menu configuration, numbering/banks/logo/PDF settings and private attachments have API and UI implementations. Manual payments support multiple allocations, partial settlement and reversal, with real outstanding balances and payment-bound receipt/payment vouchers. Starting with migration 0010, new private files are stored with their database records. Keep `PRIVATE_UPLOAD_DIR` pointing at the existing private directory for older files. See [backup and restore](docs/backup-restore.md).

Migration 0010 adds platform-assisted account recovery, approval notifications, amount thresholds and parallel review, voids and replacement drafts, financial reports, an audit viewer and a stock ledger. e-Tax, payment gateways, email delivery and production deployment are outside this update. PDF exports are business documents, without a regulatory certification claim. Shared-database upgrade/integration verification remains pending explicit authorization.

See [architecture](docs/architecture.md), [session security](docs/authentication.md), [design system](docs/design-system.md), [implementation history](docs/implementation-plan.md). Phase 1 QA reports are historical preview evidence, not current live-workspace behavior.


The web production build explicitly uses Webpack because Turbopack CSS-worker startup failed on the development host.
