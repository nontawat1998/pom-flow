# Menu, selects and feedback update

Fixed the sidebar icon stretching caused by the legacy span flex rule. Material icons occupy a fixed column; labels align left. Sign out is directly available in the sidebar and account menu.

Selects now use the official shadcn Base UI source with Material icons and existing tokens. The adapter preserves field names, grouped options, change handlers and form reset behavior. Triggers match input heights: 36px desktop and 44px touch. Compound language/date controls have a single border. Noto Sans and Noto Sans Thai are self-hosted.

Localized mutation feedback uses Sonner at the top right for five seconds, with a close button. Creation, saving, deletion and workflow decisions have distinct messages. API failures and document client-validation failures show feedback; inline errors remain for correction. Preview calls do not claim a successful save.

Approval remains server-authoritative: the document creator cannot approve their own document. Workflow editing warns when a step matches only the current account and provides a members shortcut. A blocked row-menu submission opens document readiness; its setup link opens workflow settings. No real member permissions or workflows were changed automatically.

Verification:
- PASS: lint, workspace typecheck and 55 tests across 10 files.
- PASS: local PostgreSQL browser creation/editing/submission, separate-user approval/history, provisioning and deletion cancellation/confirmation.
- PASS: workflow save, self-only warning, notification visible at four seconds and removed after five seconds, direct sign out.
- PASS: rendered states at 1872/1280/800/375px. Raw layout audit at 375/800/1280 has P0=0/P1=0. P2 suggestions remain for the 24px checkbox, 40px-wide language trigger and 11px subtitle at 800px.
- Axe passed tested states with only Base UI's intentional keyboard focus guards excluded from its aria-hidden-focus heuristic. No application controls were excluded. Evidence: .qa/ui-refinement/.

No migration or Neon writes were needed. Tests used an isolated local QA database.

Production workspace build also passed, retaining static export. Task-owned QA servers were stopped. The Select source and original upstream hash are recorded in .design-direction/shadcn-sources.json (33 components).
