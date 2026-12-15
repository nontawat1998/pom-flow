# Member names and signature PDF API fix

## Implementation

- PDF HTTP export now loads captured private signature files through the existing organization-scoped repository and supplies image buffers to PDFKit. The prior path supplied names but omitted image buffers.
- Member names are stored per organization in member_profiles. Creation accepts first/last name; Owner/Admin can edit permitted member names, including their own name. Existing email and role protections remain.
- Platform organization provisioning accepts owner first/last name. The UI requires both fields.
- Signature editors default to the member full name. Saving a profile updates the current member signature name; subsequent submissions/decisions capture it. Existing document signature snapshots stay unchanged.
- MEMBER_NAMES_ENABLED defaults false. Before migration 0009, old member/workflow/document/PDF behavior remains available and name writes fail explicitly. Enable after applying migration and restart the API.

## Migration awaiting authorization

packages/db/migrations/0009_gray_natasha_romanoff.sql creates one table with a tenant/member foreign key. It does not infer names from email or update existing documents. No shared database connection or migration was performed for this task.

## Verification

- 57 integration/unit tests passed locally, including tenant-separated name editing, owner name provisioning and an HTTP PDF image regression assertion.
- Chrome: create named member, edit existing owner name, signature name default, desktop/mobile screenshots and axe checks.
- HTTP PDF exports from synthetic QA data: draft has 1 image (logo), pending has 2 (logo + creator), approved has 3 (logo + creator + approver). Names match captured signers; approval history/email addresses remain excluded. Pending PDF rendered and visually inspected.
- Rollout check against local schema 0000-0008: login, members, workflow and PDF work with names disabled; name writes return 503.
