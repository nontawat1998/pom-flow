# shadcn/ui implementation and UI verification

The user requested clearer composition throughout the app, including text fields, and explicitly selected shadcn/ui. The existing POM Flow logo, lavender identity and centralized Thai/English/Simplified Chinese copy remain in use. No database schema, API authorization or Neon data was changed in this UI update.

## Implementation

Official source-owned components were obtained from the shadcn new-york-v4 registry. Configuration is in `apps/web/components.json`; source URLs and original source hashes are recorded in `.design-direction/shadcn-sources.json`. The upstream MIT license is retained under `apps/web/src/components/ui/LICENSE.md`. Radix supplies the interaction primitives through `radix-ui`.

Feature controls now use shared Button, Input, Textarea, Native Select, Checkbox, Label, Card, Badge, Table, Tabs, Alert, Skeleton, Pagination, Empty, Avatar, Dropdown Menu, Sidebar/Sheet, Collapsible, Toggle Group and Chart components. AppDialog and the confirmation provider compose the official Dialog and Alert Dialog primitives. The confirmation hook preserves each existing API call and cancellation path; browser-native confirmation prompts were replaced.

The official Native Select component intentionally preserves native date/select/FormData behavior. MoneyInput uses the shared Input and retains exact ungrouped submitted values while displaying comma grouping. Existing server validation and permission enforcement are unchanged.

Changes include:

- Theme mappings and explicit CSS layers keep older page rules below component utilities. Compound search controls use one Input Group focus surface; document lists have one search field.
- Settings use controlled Radix Tabs on desktop and a labeled select on smaller screens. Roles appear as separate cards; menu settings form a separate panel.
- Labels, field heights, borders, focus/error/disabled styles and spacing share the component system. Checkbox visual targets are24px, with larger associated labels where applicable.
- Dialog headers and form actions remain identifiable during scrolling. Old transform positioning was removed from new dialogs to prevent double translation.
- Mobile navigation uses a focus-trapped Sheet; its visibility no longer depends on the previous custom drawer class. Native custom focus-trap code was removed.
- Mobile document items use a grid rather than inheriting Button's horizontal layout. Search width, workflow selects, table actions and tab contrast were corrected after rendered QA.
- Page subtitles describe each management task. Empty master lists omit irrelevant zero-result pagination. Font assets and the client logo remain local.

The registry sources were adapted for44px standard controls,24px checkboxes, brand tokens, stable sidebar skeletons and React19-compatible media-query subscription via useSyncExternalStore.

## Verification

- Real dev server verification used isolated browser contexts and a dedicated local PostgreSQL WASM API harness. Requests were proxied exclusively to that harness. The initial harness session expired during the run; a new isolated harness/session was created. These were environment/test failures, not successful product checks. No real organization or Neon write was used.
-59 rendered states at1872/1280/800/375px, including dashboard, settings destinations, members/roles/master editors, payment list, invoice list/form, login/register and three-language switching: PASS; zero axe WCAG2/2.1/2.2 A/AA violations and zero uncaught runtime errors.
- Keyboard navigation for Tabs, Dropdown Menu, Dialog dismissal and mobile Sheet navigation: PASS in the tested flows.
- Nine functional assertions: customer save; catalog save with59,000.00 formatting; document creation with126,260.00 totals; draft edit; confirmation cancellation and deletion; existing-account checkbox state; role checkbox persistence; archive/filter behavior; no runtime errors. All writes were limited to disposable local QA data.
- Raw design audit:42/43 settled-page checks PASS. The remaining375px member-table audit reports text spilling inside the intentionally clipped, screen-reader-only header. The header is visually absent while the mobile member rows are readable; screenshots and axe checks confirm this is a heuristic false positive, not visible overflow. No other P0/P1 findings remain in these captures. Brand-locked Inter and24px checkbox polish notices remain intentional.
- Mandatory lint/typecheck,52 tests and full workspace build passed. Express compilation and Next.js static export both completed successfully. An earlier build run was interrupted while browser QA was active; the final serial run completed.

Raw local evidence is under ignored `.qa/ui-refresh/`: checks.json, functional.json, issues.json, screenshots, axe and design-audit outputs. The browser captures do not establish a full manual screen-reader audit or production deployment readiness. The original reported unstyled screen was not reproduced in a fresh browser context before migration; no unsupported claim about the user's cache is made.

## Review

The supplied identity is retained. Headers, filters, records and actions have separate regions; controls share their interaction behavior and typography. Desktop and mobile views were rendered rather than judged from source. No new decorative marks or unverified business claims were introduced. User-selected shadcn components supersede choosing a different component catalog. The logo remains the supplied client asset, not a newly generated mark.

After pulling these local changes into an already-running browser, reload the page to load the current component/CSS bundle. No additional migration is needed.

The new task-owned QA API on4410 was stopped and the port was verified free. Existing user services and the pre-existing QA service were left running.
