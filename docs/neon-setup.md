# Neon development setup

On 2026-11-09 the user confirmed the development target and authorized connection checks and migration execution. Migrations 0000–0002 were applied; all nine public tables and three journal entries were verified. The steps below remain setup instructions for a new environment. Keep credentials in `apps/api/.env`, which is ignored by Git. Do not paste them into chat, browser screenshots or source files.

1. Create a Neon project and select a development branch/database. Choose a suitable nearby region.
2. Open Connect and select the same Branch, Compute, Database and Role for both strings.
3. With Connection pooling enabled, copy the complete string to DATABASE_URL. With it disabled, copy the string to DIRECT_DATABASE_URL. These variable names are project conventions, not separate fields in Neon. If only the pooled URL is visible, copy it and remove only `-pooler` from the hostname to obtain the direct endpoint. Preserve password, database, region and query parameters.
4. Copy the remaining settings from `apps/api/.env.example`. For local work use http://127.0.0.1:3000 consistently; using localhost with a different WEB_ORIGIN will cause Origin/cookie issues.
5. Tell Codex the target is a development database and explicitly authorize connection checks and migration execution before asking the agent to run them.

Commands below are for explicit database operations. db:check and db:migrate were executed successfully against the authorized development target on 2026-11-09:

```powershell
cd D:\pom-flow
$env:Path = "D:\pom-flow\.tools\node_modules\.bin;$env:Path"
pnpm.cmd db:check    # read-only journal and table inventory checks
pnpm.cmd db:migrate  # writes the reviewed migrations to DIRECT_DATABASE_URL
pnpm.cmd db:check
pnpm.cmd dev
```

After initialization, sign in at /account/ with an account that has an active membership. Only configured platform owners can provision organizations. An account with a single available organization enters it on sign-in.

Keep DATABASE_URL backend-only. Check [expected and applied versions](database.md) before enabling traffic. The API never executes migrations on startup. See [health endpoints](deployment.md).

[Neon pooling and direct endpoints](https://neon.com/docs/connect/connection-pooling), [Neon transactional driver](https://neon.com/docs/serverless/serverless-driver).
