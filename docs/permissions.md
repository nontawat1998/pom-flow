# Permissions

Trusted session cookies identify users. Every API resolves membership, organization features and action grants server-side. Mutations recheck current session and grants transactionally; client roles and organization IDs never grant authority. Required initial password changes block business APIs until completed and revoke previous sessions.

Owner/Admin provision members directly in Settings; no email is sent. New accounts use an initial password and must change it. Existing accounts retain their credentials. Default organization roles are Owner, Admin, Sales, Purchasing, Approver and Viewer. Module grants are separate for view/create/edit/submit/approve/reject/cancel/export.

Only Owner can assign Admin. Admin cannot change Owner/Admin members or assign Admin. Self role changes and changes to Owner are denied. Workflow assignment additionally requires the relevant approval grant; creators cannot self-approve. Menu visibility reflects permissions, while the backend remains authoritative.

Migration 0004 adds versioned workflow/history tables, document revisions/output language, initial-password state and default role templates. It was applied only to the explicitly authorized Neon development target; existing Owner grants and passwords were preserved. Separate QA organizations are retained for integration checks.
