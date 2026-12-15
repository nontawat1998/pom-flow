# Management actions and PDF layout

- Member actions are icon-only: draw (signature), manage_accounts (edit), person_off (suspend), how_to_reg (reactivate), delete (remove). Each keeps a localized tooltip and accessible name; existing permission checks and confirmation remain.
- Role and master-data management reuse the same tooltip action component.
- Self-hosted Material Symbols subset includes the four new member action glyphs; license is retained.
- All document templates share purple headings, light horizontal item rules, a right-hand financial summary and left-hand terms/bank details. Signature blocks follow content and paginate when needed. Approval history remains application-only.
- No migrations, shared database connections, calculation or permission changes.

## Design references

- https://www.peakaccount.com/peak-manual/sales-document/create-quote/create-quotation
- https://www.peakaccount.com/peak-manual/sales-document/create-quote/print-quotation-temporary-delivery-note
- https://www.zoho.com/us/invoice/help/pdf-templates/edit-template.html

## Verification

- Local Chrome: member actions, edit-role select and signature dialog at 1872, 1280, 800 and 375 px; axe reported no violations in those captured states.
- 56 generated QA PDFs: 18 document types in 3 languages plus two 55-item multilingual stress cases. All pages A4; captured signer names retained; approval actor emails excluded. Visually checked Thai quotation, English invoice and final Chinese stress page.
- Integration/unit suite: 56 tests passed against local data. The first sandboxed attempt failed on loopback EACCES; the authorized local retry passed.
- Screenshots and generated PDFs contain synthetic QA data only.
