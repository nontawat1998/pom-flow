# Document workflow audit and usability fixes

The document pickers offered invalid party kinds, payment totals required duplicate entry, empty select placeholders concealed their intended source type, and signature captions used email addresses. These paths now share the existing server authorization and financial checks while presenting the correct choices earlier.

## Changes

- Party candidates are filtered by document category on the server before pagination. Sales require customer/both; purchasing requires supplier/both. Quick-add defaults to the corresponding kind. The API still rejects mismatched parties.
- Payment allocations default to each selected document's outstanding balance. Users may enter partial amounts per document; the payment total is computed exactly from allocations. Duplicate documents are disabled in other rows. The separate editable total has been removed.
- Incoming payments use approved INV; outgoing payments use approved BILL. Empty lists explain the required source instead of presenting an unexplained blank select.
- REC/PV use a recorded active payment against INV/BILL respectively. Payment can be recorded from inside the receipt/voucher source flow. Creating or approving the proof does not deduct the payment twice.
- Receipt payment lookup filters by source document before pagination while preserving type visibility checks.
- Select placeholders display their labels rather than option IDs.
- Organization owners can open their own name editor. Name fields and the name action remain visible even if an older API has not enabled the feature; a clear readiness notice replaces silent hiding.
- PDF signature images, names and role captions are centered. Historical email-only captions use the current organization-scoped member name for display without changing the captured document signature record. Named historical captions remain unchanged. Recipient name is a separate optional document field, copied into receipts; no person is inferred from a company name.
- Approval history is immediately visible in document details and remains excluded from PDFs.
- The document chooser groups permitted types by the shared category registry, with left-aligned labels and trailing arrows. Search and empty results work.
- Sticky form actions use bottom: 0 rather than a negative offset. Both buttons remain completely within the dialog at the top and bottom of the form.
- Chart axes abbreviate large values as K/M/B; hover formatting retains full comma-separated values.

## Document matrix

| Type | Supported creation/source |
| --- | --- |
| QTN | Direct quotation; converts to SO/INV |
| SO | Direct or QTN; converts to DN/INV |
| DN | Direct or SO; converts to INV |
| BN | Direct billing note; converts to INV |
| INV | Direct or QTN/SO/DN/BN/CON; receivable for incoming payments |
| REC | Approved INV plus active recorded incoming payment |
| PR | Direct purchase request; converts to RFQ/PO |
| RFQ | Direct or PR; converts to PO |
| PO | Direct or PR/RFQ/AR; converts to GRN/BILL |
| GRN | Direct or PO; converts to BILL |
| BILL | Direct or PO/GRN; payable for outgoing payments |
| PV | Approved BILL plus active recorded outgoing payment |
| TAX | Direct or INV; standard PDF, not e-Tax |
| CN | Approved source INV; amount adjustment checks retained |
| DBN | Approved source INV; amount adjustment checks retained |
| WHT | Direct or INV/BILL; income type and positive withholding rate required |
| AR | Direct approval request; converts to PO |
| CON | Direct contract; start/end dates and terms required; converts to INV |

## Evidence and scope

- 58 integration/unit tests passed locally, including server-side party filtering, rejected mismatches, supplier bill creation, payment filtering by source document, partial payment, overpayment rejection, reversal and tenant isolation.
- HTTP lifecycle audit passed for all 18 non-eTax types: create, submit, approve and PDF export. All 21 registry conversion routes passed; quantity reservations are checked separately from monetary adjustments.
- 19 exported QA PDFs passed full-name and signer-email checks. A historical email-only example was rendered and visually checked with centered creator, approver and recipient captions.
- Chrome passed chooser/search/sticky-action checks at 1872, 1280, 800 and 375 px; short viewport checks also passed at 1480x860, 1280x720 and 375x667. Captured states passed axe checks.
- Chrome passed named member creation, owner self-name editing, default signature name, selected-supplier BILL saving, immediately visible approval history and K/M/B axis cases.
- Chrome passed incoming/outgoing partial payments with automatic totals, BILL-to-PV, no duplicate balance deduction, and inline payment recording from the PV flow on desktop/mobile.
- All tests used isolated local QA data. No shared database migration or business data mutation was performed during these fixes. e-Tax is excluded.
- lint, typecheck and test passed; the final build result is reported in the task reply. Restart the local API/web processes to load code and environment changes.
