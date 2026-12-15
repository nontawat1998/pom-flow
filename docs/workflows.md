# Approval workflows

Owner/Admin configure sequential workflows in Settings for each supported document type. Definitions retain immutable versions; submissions retain their version even when settings change. Steps target an organization role or member with approval permission. A creator cannot approve their own document.

Drafts can be edited with optimistic revision checks, then submitted. Assigned approvers approve, reject or return with a reason. Rejection can be reopened; pending submissions can be withdrawn; draft/pending/rejected documents can be cancelled. Approved documents cannot be edited or cancelled. Transactions serialize decisions, prevent duplicate active instances and retain approval history. Parallel steps, amount thresholds and document conversion are not implemented.

PDF export requires view and export grants. It renders A4 with embedded open-license Latin/Thai/Chinese fonts, grouped monetary values, repeated table headers, page numbering and approval history. Export language is independent of interface language and does not mutate the document. PDFs are generated on demand with no-store responses and a bounded render concurrency.
