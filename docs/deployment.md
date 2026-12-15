> Phase 2 update: the Phase 1 statements below are historical where they say sessions or organization switching are unimplemented. See authentication.md for current code/status and neon-setup.md for database preparation. Database execution/integration remains pending.

# Deployment preparation

No deployment or remote repository changes were performed. No CI/CD is configured.

Build Next.js static export and upload `apps/web/out` to Cloudflare Pages. Set NEXT_PUBLIC_API_URL at build time. Express can be deployed separately to Render after authentication and production configuration are complete; add a production bind-host setting before running outside loopback. Free-tier cold starts and availability are limitations, not capacity guarantees. Load testing is required before any claim about daily active users.

Neon DATABASE_URL is backend-only. R2 private storage is deferred; never persist uploads on Render local disk. Health is `/api/v1/health`, currently reports database configuration only, not database reachability. Do not treat a health response as full readiness.

Production cross-origin sessions need explicit trusted origins, Secure/HttpOnly cookies, a reviewed SameSite policy and CSRF controls. These are not implemented yet. Current CORS restricts the configured web origin and is not an authorization mechanism. Do not enable document APIs or expose the pilot to real sensitive data before Phase 2 security and tenant checks pass.

Sources: [Next static exports](https://nextjs.org/docs/app/guides/static-exports), [Express 5 installation](https://expressjs.com/en/5x/starter/installing/).
