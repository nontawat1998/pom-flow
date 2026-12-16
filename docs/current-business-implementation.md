# Business implementation

See [architecture](architecture.md) and [schema verification](database.md) for runtime boundaries and version checks.

The [operations guide](operations-guide-th.md) covers the P5 request review and payroll workflow, multi-warehouse inventory, Excel XML imports and financial reports. The dashboard shows shortcuts according to the current organization's enabled permissions.

## Delivered scope

| Area | Behavior |
|---|---|
| Customers/suppliers | Tenant CRUD/search/archive/reactivate, contact/address/tax/branch/credit days and authoritative document snapshots. Archiving preserves history. |
| Products/services | SKU, description, unit, price, active status, master selection/quick creation, stable line snapshots. |
| Details | Due date, quotation validity, delivery/payment terms, contract dates, withholding income details; exclusive/inclusive/no-VAT modes and exact decimal net amounts. |
| Types | QTN, SO, DN, BN, INV, REC, PR, RFQ, PO, GRN, BILL, PV, TAX, CN, DBN, WHT, AR, CON: registry, validation, form, permission and PDF paths. |
| Conversion | Approved source/revision checks, strict tenant/item constraints, partial quantities, cumulative reservations, locks and idempotency. Cancelled/deleted drafts release reservations. Credit/debit notes adjust actual balances. |
| Manual payments | Incoming INV/outgoing BILL, multi-invoice allocation, partial settlement, overpayment rejection, idempotency and reasoned reversal. REC/PV require active payments and use allocated amounts; reversal cancels linked receipts/vouchers. |
| Organization settings | Issuer, banks, private logo, numbering prefix/padding/year, per-type standard/compact PDF and bank/footer controls. Issued documents retain snapshots; drafts can explicitly refresh settings. |
| Private files | Opaque storage keys, tenant/document authorization, export grant for download, validated PDF/PNG/JPEG/text, 5MB/file, 50 active files/document, controlled draft upload/removal. |
| Membership/access | Owner/Admin direct provisioning without email, custom business roles, suspension/reactivation, menu features and protected ownership/admin boundaries. Suspension immediately revokes that organization's access without affecting other memberships. |

Type-specific pages create their own document directly; overview retains the chooser. Financial types guide users through source/payment selection. Management pages omit unrelated global filters. Settings have five destinations and a mobile selector. Amounts use comma grouping; form actions stay visible and management buttons stay within their rows.

## Operations

New private file bytes and metadata share a database transaction. Legacy files remain readable via PRIVATE_UPLOAD_DIR. Preserve old logo and signature references. See [backup and restore](backup-restore.md).

The system supports manual payments, approval notifications, parallel and threshold workflows, assisted password recovery, stock movements, personal attendance and manager payroll. No payment gateway, email service, e-Tax submission or production hosting is included.

## Historical verification from 2026-11-10


- `pnpm.cmd lint`, `typecheck`, `test`, `build`: PASS. 52 tests across10 files; static web export and independent Express build pass.
- Local PostgreSQL integration:8 tests covering upgrade, all18 types, no-year numbering, partial conversion, snapshots/archive, tenant boundaries, allocation/credit/debit/reversal, receipt binding, custom-role escalation, suspension and private file/logo access.
- Browser workflow: provisioning, issuer/logo/numbering/templates, masters, typed creation/edit, attachment, separate-user approval, partial conversion, partial payment, receipt, reversal, role assignment and suspension/reactivation PASS.
- Responsive1440/1280/800/375px: seven management states per size, no page overflow and zero axe WCAG2/2.1/2.2 A/AA violations. This is scoped automated evidence, not complete manual accessibility certification.
- Three-language switching PASS; no uncaught browser runtime errors. Final browser/PDF run:36 groups PASS. Ignored local evidence: `.qa/business/summary.json`, `results.json`, `evidence/`.
- PDF18 types ×3 languages plus60-line multilingual PO:55 valid A4 PDFs with extractable text. QTN/INV/REC/WHT/CON/GRN and first/continuation/last pages of the7-page PO were rendered with Poppler and visually inspected.

QA fixes include master response parsing, draft item identity leakage, qualified KPI correlations, logo credentials/CORS, HTML numbering pattern, distinct detail/allocation query cache keys, accessible role-button names and action CSS that previously overlapped the next mobile row.
