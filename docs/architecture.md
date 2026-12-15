> Historical architecture baseline. Sessions and organization switching were subsequently implemented. The latest master data, payments, files, access and document changes are described in [current business implementation](current-business-implementation.md). Pending migrations0005–0007 have only been tested locally, without Neon access.

# Architecture

Native pnpm monorepo. `apps/web` is Next.js App Router with `output: export` and a client application shell. Static hosting does not require Next.js server actions or sessions. Express owns `/api/v1`. React Query fetches the public health contract; TanStack Table renders document rows. Recharts renders monthly analytics. Shared package provides contracts, document registry and pure effective permission evaluation. Database package provides Drizzle models and a lazy Neon factory; no database client is created during UI rendering or startup.

App shell has one outer container, a persistent 260px sidebar separated by a vertical border, and main content. Responsive navigation becomes a drawer. Default preview is visibly labelled and uses a separate fixture module. Live mode shows no fixture numbers or rows. Preview role changes are presentation exercises only.

Protected endpoints currently return 401, even with forged role or tenant headers. Authentication is deliberately deferred to Phase 2. Future middleware must derive user and tenant from verified server sessions and membership, load permissions on the server, and enforce resource scopes in repository queries. Never pass browser role previews to authorization.

Next phases: session/auth + tenant membership; master data; a shared document identity/items/reference model with type-specific validation; versioned workflow definitions and immutable approval actions. No document CRUD, financial totals or approval engine is claimed in Phase 1.

Navigation uses local section state for Phase 1. Deep links and browser history for document/detail pages remain deferred. No queues, Redis, Turborepo or automated deployment.
