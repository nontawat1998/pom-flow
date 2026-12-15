# Migration readiness and remaining gaps — 2026-11-09

Historical gap review. The selected nine business areas were subsequently implemented locally; see [current implementation](current-business-implementation.md). Pending migrations are now0005–0007. This document describes the earlier baseline, not the current feature inventory; no later Neon application is implied.

Read-only review of current code, schema, and the two supplied requirements documents. Requirements documents are reference material; current user instructions take precedence, especially direct member provisioning without email. This review does not authorize implementation of every original requirement, database access, or migration execution.

## Verified baseline

Migrations0000–0004 were previously applied to development. Migration0005 is a local draft only: organizations.profile, documents.issuer, documents.deleted_at. It has not been applied. Six document types support creation: QTN, INV, REC, PR, PO, AR. Shared registry contains fourteen codes; registry presence is not a functioning document engine. The original broader brief also includes SO, DN, BN, RFQ and e-Tax. QT/QTN and RC/REC are naming aliases to resolve compatibly, not new duplicate document types.

## Proposed scope before the next application round

| Area | Current gap | Database implications | Recommended handling |
|---|---|---|---|
| Issuer and deletion | Code prepared; no live verification |0005 already drafted | Keep pending until authorized; integration-test after application |
| Customer/supplier master data | party is only a name string; no counterpart address/tax/contact snapshot | Tenant-scoped parties/addresses, document party reference and immutable snapshot | Include before practical document issuance |
| Products/services and units | Free description and amounts only; no catalog/SKU/unit | Tenant-scoped catalog/units and item references/snapshots | Include with master-data CRUD; service-first, no speculative stock ledger |
| Business document fields | No due date, quotation validity, payment terms, delivery date or bank instructions | Typed common fields/type-specific payload and versioned configuration | Define validation per type; preserve historical values |
| Remaining document types | GRN/BILL/PV/TAX/CN/DBN/WHT/CON are registry-only; SO/DN/BN/RFQ/e-Tax absent | Shared identity can be reused; type-specific details and constraints may be needed | Implement ordinary business types with their validation; keep e-Tax disabled pending separate work |
| Document conversion | No QTN→SO/INV or PR→PO→GRN→BILL references; no partial quantity tracking | Typed document/item links and quantity/allocation records | Design with duplicate/concurrent conversion protection |
| Payments and settlement | No payments, allocation, reversal or partial-settlement calculation; outstanding is approved INV face amount | Payment records, invoice allocations and reversal/audit links | Implement before claiming outstanding balances or settled status |
| Taxes and monetary modes | Only fixed line discount and document-level tax percentage | Explicit supported tax/discount modes and snapshots; type-specific tax details | Agree business rules and rounding before expanding schema/calculation; no compliance claim |
| Organization document settings | Hardcoded number pattern, fixed PDF, shared brand | Versioned numbering/template/bank/logo asset settings | Configure within existing sequence integrity; preserve issued records |
| Attachments | No upload/private storage/metadata/authorization | Tenant/document-scoped file metadata; private object keys | Add only with actual private storage and validated upload/download implementation |
| Membership/account lifecycle | No suspension/reactivation, ownership transfer or account-recovery flow | May require membership status and scoped recovery/session records | Design authorization first; org admins must not arbitrarily reset a shared multi-organization account |
| Role/menu management | Presets only; no custom grant/feature editor; delete shares edit grant | Existing roles/permissions/features reusable; explicit action/scope semantics may need additions | Reuse existing tables; do not add duplicate role systems |
| Approval extensions | Sequential only; no amount thresholds, optional/parallel steps or explicit historical-version activation UI | Versioned JSON conditions may suffice; parallel decisions need new identity/uniqueness design | Define expected behavior first; preserve active-version and self-approval guarantees |
| Notifications | No persisted in-app events/read state | Tenant/user notification records; delivery/idempotency strategy | In-app only by default; no email invitation service |
| Audit/revisions/trash | Audit action strings, not before/after snapshots; no trash/restore UI, deletion actor/reason or full draft history | Structured audit metadata and revision snapshots if required | Preserve immutable history; restore can reuse deleted_at, subject to lifecycle checks |

## Gaps that do not inherently require new tables

- Document Center status/creator/customer filters, sorting and duplicate-draft action.
- Real deep links/back/forward navigation for typed document/list/detail pages.
- Consistent create/edit/delete confirmations, loading/retry/empty states and permission messaging.
- Global search behavior, persisted user preferences and remaining translation parity.
- PDF templates per document type and organization, issuer labels, counterpart details, signature/stamp placement once their data model is decided.
- QA for each role, tenant isolation, stale revisions, numbering, conversions/payment concurrency, long PDFs and responsive layouts.
- Correct outdated historical documentation so it does not describe current workflow/PDF as unimplemented.
- Deployment configuration, operational backup/restore and production checks; none are implied by a development migration.

## Recommendation

For a useful next milestone, group issuer/party/catalog data, typed document fields, numbering/configuration, ordinary document conversion, payment allocation, attachment metadata, structured history and membership lifecycle only after their APIs/UI and validation are ready. Reuse existing permission/workflow tables where possible. Do not create empty speculative tables just to avoid future migrations.

One application round can run several ordered pending migration files using the existing Drizzle migrator; it does not require one giant SQL file. Never rewrite previously applied0000–0004. Amend or replace0005 only while it remains unapplied, with consistent schema snapshots/journal. A fresh preflight and targeted QA are still required before any authorized execution. Future requirements can legitimately require later migrations; there is no claim of a forever-final schema.

No database connection, schema edit, migration generation or execution was performed during this review. Only this inventory document was added.
