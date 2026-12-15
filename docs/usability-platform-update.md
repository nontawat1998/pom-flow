# Workspace usability and platform administration

Organization creation is restricted to authenticated user IDs in the server-only `PLATFORM_OWNER_USER_IDS` allowlist. Tenant Owner/Admin roles cannot create organizations. The selected platform account was resolved by email using a read-only development database lookup and configured locally. Its password was not changed. Restart the API to load the configuration. No migration is required.

Platform administrators can assign an existing owner or provision an owner with a temporary password. Existing account passwords cannot be overwritten through this flow. New owners must change their temporary password. Provisioning another owner's organization grants the platform administrator no implicit membership or business-data access.

Login selects the workspace automatically when there is exactly one active membership. Users can switch their own workspaces from the sidebar. Accounts without membership receive guidance instead of a self-service organization creation form.

Document row menus expose preview, draft editing, submission and deletion according to server capabilities. Deletion requires confirmation. Approval actions precede PDF/history/attachments in the review panel. Workflow steps select people or roles from one grouped control; self approval remains prohibited.

Recipient and product pickers combine search and selection. Desktop fields use 36px height and touch layouts use 44px. Recipient address/tax details are collapsed initially. Feature controls use shared shadcn primitives; Command and Popover upstream sources are recorded in `.design-direction/shadcn-sources.json`.

Icons use self-hosted Google Material Symbols with the upstream Apache license. The source audit found 32 recorded shadcn source components, 21 Material adapter import sites, zero Lucide imports/dependency, and zero native feature controls bypassing shared primitives. Chart SVGs remain charts; the supplied brand logo is unchanged.

Browser verification used an isolated local PGlite API, not Neon writes: login, master selection, persistence, row editing/submission, another user's approval/history, separate-owner provisioning, forced password change, tenant restrictions and deletion cancellation/confirmation passed. Responsive captures covered 1872, 1280, 800 and 375px. Tested states had zero axe violations. Evidence is retained locally under `.qa/ux-system/`; `results.json` is the current end-to-end result, while earlier failure artifacts are historical.

The application found at port 3000 during QA belonged to a different service. Verification used temporary ports 4430/4420 without stopping that service.

Final verification: lint, workspace typecheck, 55 tests across 10 files, and the complete workspace production build passed. The web build retains static export compatibility. Task-owned QA servers were stopped; no user-owned service was stopped.
