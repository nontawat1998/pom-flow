# Workflow and membership verification — 2026-11-09

Migration 0004 was applied to the authorized Neon development database. Integration run 71d4dd1e passed 20 check groups; data is retained in separate QA organizations. No email was sent and no existing customer password or Owner grant was changed.

Verified: default roles; Owner/Admin direct account provisioning; initial-password gating and session revocation; existing-account password preservation; blocked self escalation and Owner/Admin edits; cross-tenant and cross-module denial; exact 63,130.00 totals; optimistic draft revisions; sequential workflow version isolation; self-approval denial; concurrent final approval (200/409); rejection/return/withdraw/cancel history; real KPIs; export permission; immediate grant revocation.

Browser verification: Chrome at 1440, 1366, 768 and 390px. Context-specific create, grouped monetary input/totals, real saves and no viewport overflow passed. Dashboard chooser, approval action, member provisioning, workflow save and mandatory first-password change/read-only navigation passed. Axe scans found zero violations in the tested form viewports and settings state. This is scoped evidence, not a complete accessibility certification.

PDF verification: all three language downloads passed; A4 and expected totals were extracted from four PDFs. The 50-row mixed-language document has eight pages. Thai approved PDF and a Chinese continuation page were visually reviewed for fonts, headers, rows, totals and page numbers. WOFF2 embedding failed with mixed text; converted the same open-license font assets to TTF and verified the repair against the original QA document before rerunning integration.

Evidence is retained locally under .qa/workflow/evidence; detailed results in .qa/workflow/results.json. QA runs create separate development records and do not imply production readiness.

Validation: lint and typecheck passed; 27 unit/API tests passed outside the restricted localhost sandbox. Turbopack failed while spawning its CSS worker on this host; the build script now uses Webpack, whose static export succeeded.
