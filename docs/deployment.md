# Runtime requirements

## Delivery checks

The [CI workflow](../.github/workflows/ci.yml) runs on pull requests targeting main, pushes to main and manual dispatch. It has read-only repository permissions and no deployment step. It requires no application secrets. GitHub must have Actions enabled for checks to run.

For local verification, use Node 22.19+ and the pnpm version declared in package.json. Start with a clean checkout without environment files. Inspect `git ls-files -ci --exclude-standard` for tracked files that match ignore rules. Resolve any matches before publishing. This check only examines paths.

Run `pnpm install --frozen-lockfile` and then `pnpm verify`. The checks stop on the first failure. The test suite uses isolated PostgreSQL WASM fixtures. The final step checks the compiled database and API entry points and the exported home, account and settings pages. Database operations and release approvals remain separate.

## Health checks

- GET /api/v1/health retains the phase 1 compatibility response. It only reports configuration.
- GET /api/v1/health/live checks the API process independently of PostgreSQL.
- GET /api/v1/health/ready returns 200 after matching Drizzle timestamps and hashes and the public table inventory. Missing configuration, an unreadable journal, schema mismatch, errors or a three-second HTTP deadline return 503 without connection details. Concurrent requests share one pending check. The deadline does not cancel database work. Configure a finite database statement timeout and alert on sustained failures. Route traffic using readiness and restart using liveness.
- Package packages/db/migrations including meta alongside packages/db/dist. The API database role needs read access to drizzle.__drizzle_migrations. Check with pnpm db:check only on an authorized target. This checks metadata, not column drift or write access. Investigate discrepancies before changing any history.

## Browser and tenant boundary

Build apps/web/out with NEXT_PUBLIC_API_URL pointing at the HTTPS API. Prefer https://app.example.com and https://api.example.com under one site. Set NODE_ENV=production, WEB_ORIGIN=https://app.example.com and SESSION_COOKIE_SAMESITE=lax. Use an exact origin. Keep the __Host-pom_session cookie host-only, Secure, HttpOnly and Path=/. Keep credentialed requests, Origin checks and CSRF tokens. Separate provider domains require explicit review before using SameSite=None and may still fail with third-party cookie blocking.

Verify login, reload, organization switch, reload, logout and denial of stale sessions on each supported browser. Check rejected origins and missing CSRF. Organization provisioning and assisted recovery remain restricted to configured platform owners. Tenant ownership alone gives no platform access. Keep role checks and locked transaction rechecks. No e-Tax certification, automated email delivery or gateway processing is supplied.

## Single API process only

Use one replica and one worker. In-memory counters reset on restart and multiply across workers. Per-IP limits are 10 failed logins per 15 minutes, 10 combined registration/recovery attempts per 15 minutes, 20 password operations per 15 minutes and 60 uploads per hour. PDF rendering allows two active jobs per process. Respect HTTP 429 and Retry-After. Avoid unbounded retries.

Express defaults to the socket address. Behind a reverse proxy, requests may share one quota. Before public traffic verify trusted proxy addresses, forwarding-header replacement and client IP attribution. Never blindly trust forwarded headers. Before scaling out, enforce shared atomic quotas and a bounded global PDF queue or leases, then test aggregate limits, worker failure and recovery. Keep database secrets server-only and private file storage off ephemeral disks.
