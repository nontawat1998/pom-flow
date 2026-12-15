# Business implementation — 2026-11-10

Status update: after this local implementation report, the user explicitly authorized Neon development execution. Pending0005–0007 were applied and verified on2026-11-10; see [migration verification](neon-migration-0005-0007.md). References below to pending/shared access describe the earlier implementation checkpoint.

The selected nine areas now have schema, Express API and static-export-compatible UI implementations. e-Tax is excluded. Verification uses isolated local PostgreSQL WASM (PGlite); no database credentials were loaded, no Neon connection or shared migration was executed, and no real organization data was changed.

## Delivered scope

| Area | Behavior |
|---|---|
| Customers/suppliers | Tenant CRUD/search/archive/reactivate, contact/address/tax/branch/credit days and authoritative document snapshots. Archiving preserves history. |
| Products/services | SKU, description, unit, price, active status, master selection/quick creation, stable line snapshots. |
| Details | Due date, quotation validity, delivery/payment terms, contract dates, withholding income details; exclusive/inclusive/no-VAT modes and exact decimal net amounts. |
| Types | QTN, SO, DN, BN, INV, REC, PR, RFQ, PO, GRN, BILL, PV, TAX, CN, DBN, WHT, AR, CON: registry, validation, form, permission and PDF paths. |
| Conversion | Approved source/revision checks, strict tenant/item constraints, partial quantities, cumulative reservations, locks and idempotency. Cancelled/deleted drafts release reservations. Credit/debit notes adjust actual balances. |
| Manual payments | Incoming INV/outgoing BILL, multi-invoice allocation, partial settlement, overpayment rejection, idempotency and reasoned reversal. REC/PV require active payments and use allocated amounts; reversal cancels linked receipts/vouchers. |
| Organization settings | Issuer, banks, private logo, numbering prefix/padding/year, per-type standard/compact PDF and bank/history/footer controls. Issued documents retain snapshots; drafts can explicitly refresh settings. |
| Private files | Opaque filesystem keys, tenant/document authorization, export grant for download, validated PDF/PNG/JPEG/text, 5MB/file, 50 active files/document, controlled draft upload/removal. |
| Membership/access | Owner/Admin direct provisioning without email, custom business roles, suspension/reactivation, menu features and protected ownership/admin boundaries. Suspension immediately revokes that organization's access without affecting other memberships. |

Type-specific pages create their own document directly; overview retains the chooser. Financial types guide users through source/payment selection. Management pages omit unrelated global filters. Settings have five destinations and a mobile selector. Amounts use comma grouping; form actions stay visible and management buttons stay within their rows.

## Pending migration batch

One authorized application round can apply these pending files in journal order:

1. `0005_handy_silver_samurai.sql`: issuer profile/snapshot and soft deletion.
2. `0006_old_clea.sql`: seven business tables, member active flag, details/snapshots/net payable, additive grants/features and legacy amount backfill.
3. `0007_groovy_queen_noir.sql`: source-item parent constraints, link positions, source/payment references and duplicate receipt guard.

Existing0000–0004 are preserved. Local replay creates23 business tables. Upgrade testing starts at schema0004 and verifies passwords, amounts, custom grants and disabled menus survive0005–0007. Custom grants are not broadened. These migrations are NOT applied to Neon. This API revision requires them before business operations against the shared database.

## Verification

- `pnpm.cmd lint`, `typecheck`, `test`, `build`: PASS. 52 tests across10 files; static web export and independent Express build pass.
- Local PostgreSQL integration:8 tests covering upgrade, all18 types, no-year numbering, partial conversion, snapshots/archive, tenant boundaries, allocation/credit/debit/reversal, receipt binding, custom-role escalation, suspension and private file/logo access.
- Browser workflow: provisioning, issuer/logo/numbering/templates, masters, typed creation/edit, attachment, separate-user approval, partial conversion, partial payment, receipt, reversal, role assignment and suspension/reactivation PASS.
- Responsive1440/1280/800/375px: seven management states per size, no page overflow and zero axe WCAG2/2.1/2.2 A/AA violations. This is scoped automated evidence, not complete manual accessibility certification.
- Three-language switching PASS; no uncaught browser runtime errors. Final browser/PDF run:36 groups PASS. Ignored local evidence: `.qa/business/summary.json`, `results.json`, `evidence/`.
- PDF18 types ×3 languages plus60-line multilingual PO:55 valid A4 PDFs with extractable text. QTN/INV/REC/WHT/CON/GRN and first/continuation/last pages of the7-page PO were rendered with Poppler and visually inspected.

QA fixes include master response parsing, draft item identity leakage, qualified KPI correlations, logo credentials/CORS, HTML numbering pattern, distinct detail/allocation query cache keys, accessible role-button names and action CSS that previously overlapped the next mobile row.

## Boundaries and operation

Payments are manual; no bank or payment gateway integration. Private storage defaults to `.data/private-uploads`; configure `PRIVATE_UPLOAD_DIR` as persistent private storage and back it up with the database. Old logos are retained for document snapshots. A failed upload transaction may leave an unreferenced opaque local file; automated orphan collection is not implemented.

PDFs are ordinary business exports without official tax-form/legal certification. e-Tax signing/submission, advanced parallel/conditional workflows, email/password recovery, stock accounting and production hosting remain outside this selected scope. Shared PostgreSQL/Neon integration still needs separately authorized execution and verification. Local evidence does not establish deployed readiness.

Task-owned4300/4400 servers were stopped; no user-owned service was stopped.
