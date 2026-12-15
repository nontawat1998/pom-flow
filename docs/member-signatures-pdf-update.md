# Member management, signatures and shared PDF layout

The member role chooser uses controlled state through creation and edit/save. Owner/Admin have an explicit Edit member action beside suspension; editing changes only role and active status, preserving the existing Owner/Admin/self-management protections and leaving login email unchanged. The role directory is a table and permission columns/row names stay visible inside their own scroll region.

Issuer settings now expose the existing private organization-logo uploader. The document settings page shares the same logo field. Updating the logo preserves bank accounts and numbering settings. Organization choice uses aligned workspace cards with a clear entry action and removes the duplicate heading/sign-in copy.

Member signatures:

- Signature images are bound to a member within one organization, with a printed signer name. Owner/Admin manage them from the member table, including their own signature where authorized.
- PNG/JPEG assets reuse private file validation and access checks; cross-tenant attachment is rejected. Referenced signature assets cannot be deleted through the attachment endpoint.
- Submission captures the creator signature; approval captures each approver's signature. Captured file IDs and names remain stable after later member changes. Approved/completed PDFs print captured signatures; drafts and cancelled documents do not falsely print them as signed.
- Migration 0008_eminent_eternals.sql adds member_signatures/document_signatures and expands the private file kind check. It was applied to the explicitly authorized Neon development target after verifying the existing eight migration hashes. The ledger now has nine matching entries and the new schema was verified. Existing user, document and membership counts were unchanged.
- MEMBER_SIGNATURES_ENABLED defaults false for safe pre-migration rollout. The local API environment is now configured true after successful migration. Restart the API once to load it. The old 0000–0007 schema was separately tested with signatures disabled: document creation/approval/read/PDF continue working and signature endpoints report unavailable.

PDFs use one A4 structure across all18 non-eTax document types: logo/title and metadata, two-column issuer/recipient details, numbered grid with quantity/unit/prices/discounts, totals, terms/bank/footer and signature blocks. Headers repeat on continuation pages, long descriptions split safely, and narrow numeric columns fit their formatted values. Approval history is never printed, including when an older stored template contains showHistory=true. The application exposes history through an explicit button with actors, steps, timestamps and comments.

Verification:

- Lint, workspace typecheck and56 tests passed, including signature tenant isolation and immutable snapshots.
- Local browser checks passed for role selection plus stored role, Owner/Admin role/status editing, logo upload/preview/removal, unchanged other settings, role creation/sticky headers and two-workspace selection.
- Pointer selection is constrained to the dialog body; it does not cover the title. Signature upload and history disclosure passed. Responsive checks covered1872/1280/800/375px. Mobile action overflow and overlapping member cards were corrected.
- Generated56 PDF fixtures:18 types ×3 languages, plus two six-page stress documents. Text extraction confirmed history and action emails are absent, captured signer names remain, and all pages use A4. Representative Thai/English/Chinese first pages, continuation pages and the final signature page were rendered and visually reviewed. Synthetic signature fixtures are marked QA ONLY.
- Browser and PDF fixture writes used local PGlite and ignored .qa folders. Only the authorized migration and local enablement configuration touched Neon-related deployment state; no real member signature or document was created for testing.

Evidence: .qa/member-settings/final, .qa/signature-ui, .qa/signature-pdf/inspection.json. Example: .qa/signature-pdf/rendered/QTN-th.pdf.

Final workspace production/static export build PASS. Task-owned local QA services stopped; existing user-owned services were not restarted.
