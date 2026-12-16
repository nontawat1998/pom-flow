# POM Flow

Smart Documents. Seamless Workflow. — Pomeranian Labs

The default workspace now uses real authenticated organization data. There is no demo-data fallback. Empty organizations show zero KPIs and empty tables/charts. Users sign in at `/account/`. A single membership opens automatically. Only configured platform owners provision organizations.

## Database and operations

The [Drizzle journal](packages/db/migrations/meta/_journal.json) defines the expected history through 0012, including attendance, payroll, workforce requests and warehouses. Check applied state separately for each authorized environment using the [database guide](docs/database.md). See [runtime checks](docs/deployment.md), [backup and restore](docs/backup-restore.md) and [navigation](docs/architecture.md).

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

### P5 operations

See the [Thai operations guide](docs/operations-guide-th.md) for document settlement, warehouse reconciliation, imports and payroll closing.

Apply migration 0012 on an authorized target before using this version. Readiness checks require the two new tables. The migration leaves existing documents and closed statements unchanged.

- Workforce uses Bangkok dates. Set a same-day shift start and paid minutes in each monthly schedule to track lateness and early departure. These indicators do not add a second deduction. A full day of approved leave with no work credits scheduled monthly or daily employees. Hourly employees earn for worked time. Holidays use off-day rates. By default overtime follows actual attendance. The optional approval cap limits daily overtime and off-day minutes to approved requests. Resolve pending requests before closing payroll. Employees can withdraw their pending requests, and a different manager must review them. Closed months have downloadable payslips.
- Finance shows current receivable and payable aging, year-to-date cash flow from active payments and a document margin from approved invoices less supplier bills, adjusted for credit and debit notes before tax. This margin excludes payroll, depreciation and other costs outside these documents.
- In master data, use Excel XML Spreadsheet 2003 templates (.xml). Keep the column order, preserve text identifiers, and import at most 500 new rows per batch. Product SKUs must be unique within the organization. A duplicate SKU rolls back the batch. Importing contacts creates new contacts.
- Configure named warehouses and a per-warehouse low-stock threshold from the catalog. Approved GRN and DN items use the selected warehouse. Existing movements stay in the main warehouse. The report flags stock at or below the threshold for products with movements, grouped by unit. Voiding a document reverses its original movement.
- Dashboard shortcuts follow organization roles and enabled permissions. Counts for sales and purchasing use the selected dashboard period.

## Business operations and limits

Customer/supplier/catalog administration, custom business roles, member suspension/reactivation, organization menu configuration, numbering/banks/logo/PDF settings and private attachments have API and UI implementations. Manual payments support multiple allocations, partial settlement and reversal, with real outstanding balances and payment-bound receipt/payment vouchers. Starting with migration 0010, new private files are stored with their database records. Keep `PRIVATE_UPLOAD_DIR` pointing at the existing private directory for older files. See [backup and restore](docs/backup-restore.md).

Migration 0010 adds platform-assisted account recovery, approval notifications, amount thresholds and parallel review, voids and replacement drafts, financial reports, an audit viewer and a stock ledger. e-Tax, payment gateways, email delivery and production deployment are outside this update. PDF exports are business documents, without a regulatory certification claim. Check the migration state separately for each environment.

See [architecture](docs/architecture.md), [session security](docs/authentication.md), [design system](docs/design-system.md), [implementation history](docs/implementation-plan.md). Phase 1 QA reports are historical preview evidence, not current live-workspace behavior.


The web production build explicitly uses Webpack because Turbopack CSS-worker startup failed on the development host.
