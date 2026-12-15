# Live draft document engine — 2026-11-09

Historical verification record. For the current18-type business engine, local QA and pending0005–0007 migrations, see [current business implementation](current-business-implementation.md). Later local changes have not been applied to Neon.

## Implemented

Normal application startup always queries the authenticated session and selected organization. It does not import preview fixtures or honor the previous preview-mode preference. Anonymous users see sign-in/organization setup. Missing data produces zero counts and explicit empty tables/charts; API errors produce an error/retry state rather than fabricated values.

QTN, INV, REC, PR, PO and AR can be created and persisted as drafts with document date, party, reference, remarks, quantity, price, fixed line discount and a document-level tax rate. Additional registry types remain unavailable for creation. Editing, cancellation, conversion, approval submission, workflow, payments, attachments and PDF are not implemented in this slice. No tax-compliance capability is claimed.

Amounts use decimal strings and BigInt scaled arithmetic. Quantities support three decimals; prices and discounts support two. Each line rounds half up to two decimals; discount is deducted before document-level tax. Tax rounds half up to two decimals. Server calculation is authoritative. Line discounts cannot exceed the gross line amount, total is bounded, and invalid inputs/status fields are rejected.

Migration 0003_dusty_firelord.sql was explicitly authorized and applied to the existing development database, adding documents, document_items and document_sequences (12 public tables total). The generated composite FK initially preceded its required unique index; the unsuccessful attempt rolled back entirely, then the unapplied migration was reordered and applied successfully. Existing data was not removed or changed.

Numbers have format TYPE-YEAR-000001, scoped by organization/type/year. Sequence allocation and document/items/audit insertion share one transaction. Membership, session expiry, create grant and enabled feature are rechecked under locks in that transaction. An idempotency key is scoped to organization and creator, serializes duplicate submissions, and rejects a reused key with a different validated payload. Item foreign keys include organization ID.

Listing, detail and summary queries are tenant-scoped and filtered by permitted document types. Lists provide 25-row pagination, date range, document type and literal number/party search. Dates default to the current Bangkok calendar year when omitted from the API; the UI defaults to the current month. Recent rows, monthly count/value charts, distribution and total KPI read persisted documents. Pending/completed/outstanding are zero in this draft-only slice; the database currently constrains documents to draft. Workflow and settlement logic must replace this limitation before those states are enabled.

## API

- GET /api/v1/organizations/:organizationId/documents?from=YYYY-MM-DD&to=YYYY-MM-DD&q=...&page=1&type=QTN
- GET /api/v1/organizations/:organizationId/documents/:documentId
- POST /api/v1/organizations/:organizationId/documents — JSON body validated by documentInputSchema; requires session, trusted Origin, x-csrf-token and UUID idempotency-key
- GET /api/v1/organizations/:organizationId/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD

## Verification

Lint, strict workspace type checking and production/static builds pass. 21 unit/API tests pass, including exact decimals, rounding, invalid inputs, sessions and grants. Existing auth assertions were preserved; their test fixture now supplies the document repository required by the live dashboard route.

Real Neon integration and browser checks passed: registration and organization creation; empty summaries; persistence of all six document types with total 0.32 from 3 × 0.10 plus 7% tax; item detail retrieval; cross-tenant list/dashboard denial and scoped detail 404; CSRF and arbitrary-status rejection; four duplicate concurrent submissions producing one document; four distinct concurrent submissions producing unique numbers; summary/table counts agreeing at 11 while the other organization remains zero. Browser creation at 1440, 1366, 768 and 390 persisted a PO total of 203.30 (2 × 100 less 10, plus 7%) and survived reload. All 17 unique integration/browser check groups passed. Axe scans found no violations in the tested empty dashboard and open creation form at each requested width. This is not a full manual accessibility or production readiness audit.

Two mobile probe failures were observation timing errors: they asserted empty/saved row counts while the independent list query was still loading. The probe was corrected to wait for the app-owned empty/row marker, and the affected mobile checks passed from a fresh QA account. No passing API flow was rerun unnecessarily.

Tests used explicitly authorized QA accounts/organizations only. QA rows remain in their separate organizations; none were seeded into the user's organization. Original server processes on 3000/4000 were not stopped. QA used 4300/4400 and the task-owned processes were stopped after testing. Local evidence is in .qa/documents, including final-results.json and screenshots.

## Next work

Implement draft editing/cancellation and typed master data, then document references/conversion and versioned approval workflows, followed by PDF/private attachments and payment settlement. Retest transactions and permissions for every added operation. No workflow, PDF, accounting balance or deployed-capacity claim is implied by this slice.

Final read-only database verification: 12 public tables and 4 applied migrations. Authorized retained QA fixtures: 4 accounts, 8 separate organizations and 16 documents (includes the partial timing-probe attempts). No existing user data was deleted or modified. The final transparent-logo asset was separately checked on desktop/mobile with mocked read-only API responses: all three interface languages fit without page overflow, and the served favicon hash matches the transparent source PNG.
