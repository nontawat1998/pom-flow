# UI follow-up: active states, selects, approval counts and cards

- Active tabs use the primary purple token with white text; current navigation retains an explicit selected state.
- Base UI Select portals now render inside the owning Radix Dialog. A small dismissal context coordinates Escape so a popup closes before its parent form. Shared select labels come from visible field labels. Pointer-selected tax mode and PDF locale were verified in the saved document payload; keyboard selection and two-step Escape were exercised separately.
- Sidebar pending badges use the authenticated approval inbox total on every accessible page. Existing mutation invalidation refreshes it after decisions; a 30-second refresh picks up external changes. This is the current user's actionable inbox, whereas the dashboard KPI is organization-wide pending volume for its date range.
- Multi-line approval rows and mobile document rows are excluded from the fixed-height control rule; icons fit inside their dedicated containers. Standard controls retain the requested 36px/44px heights and 12px radius.
- Dashboard analytics and records use separate grid proportions and responsive stacking. The overview recent table keeps number, party, amount, status and actions; full document tables retain type and updated date. PDF language occupies its own row above the two PDF actions.

UI/UX Pro Max was consulted for modal interaction, visible labels, focus, icon semantics and responsive layout. Client logo, lavender identity, Noto font stack and permission boundaries were preserved.

Browser evidence is in .qa/five-fixes/: active login/register tabs, pointer selection and persistence inside a document dialog, cross-page pending counts, count invalidation after approval and dashboard captures at1872/1280/800/375px. Keyboard evidence is in its keyboard/ subfolder. Axe checks exclude only intentional Base UI focus guards. Tested states had no remaining axe violations or page runtime errors.

All data writes during testing used the isolated local PGlite API. No Neon connection, migration or real workflow modification was needed.

Final verification: lint, workspace typecheck,55 tests and full production/static export build PASS. Task-owned QA servers stopped.
