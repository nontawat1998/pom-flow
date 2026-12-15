# POM Flow architecture

## Client and navigation

Next.js exports static pages at `/`, `/settings/` and `/account/`. The React shell fetches session and organization data through Express. React Query keys include the active organization for tenant data. The dashboard uses TanStack Table for records and Recharts for analytics. Shared registries and th/en/zh-CN dictionaries supply document labels and permissions.

The dashboard stores the section and optional document UUID in a URL fragment. Examples include `/#QTN`, `/#payments`, `/#workforce` and `/#documents/<uuid>`. A reload restores the selection. Back and Forward restore prior entries. Unknown sections fall back to the entry page. Search text, form contents and session material stay out of links. A link never switches the organization. The API verifies document access in the current organization.

## Request and data boundaries

- Express owns `/api/v1`. A hashed session resolves the user. Tenant routes resolve active membership from the database. Writes require the trusted origin and CSRF. See [authentication](authentication.md).
- `tenantContext` in `auth.guards.ts` checks common request policy. Routes that need an actual document or personal identifier enforce the corresponding scope separately. State changes recheck locked authority inside the transaction. Manager operations require both a management role and the settings grant. See [permissions](permissions.md).
- Document queries live in `document.queries.ts`. The document repository handles numbering, optimistic revisions, idempotent creates and conversion writes. The business repository composes payment, file and workforce repositories. The document core uses exact decimal arithmetic and shared validation.
- Workflow versions, actions and document signatures are persisted. Signed document PDFs are generated on demand. [Approval rules](workflows.md) and [business operations](current-business-implementation.md) describe the scope.

## Operations

The [Drizzle journal](../packages/db/migrations/meta/_journal.json) defines migration order. The [database guide](database.md) distinguishes expected and applied state. See [runtime requirements](deployment.md) and [backup and restore](backup-restore.md). There is no automated deployment.
