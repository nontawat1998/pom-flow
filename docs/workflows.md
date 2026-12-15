# Approval workflows

Owner and Admin roles with the settings configuration grant manage versions by document type. Submissions keep their workflow version. Changes to a definition apply to subsequent submissions. Steps can target members or roles. The engine supports sequential stages, parallel decisions and amount thresholds. Eligibility depends on current membership, feature access, grants and assignment. Creators cannot approve their own documents.

Draft edits require the current revision. A pending submission can be withdrawn or returned for revision. A rejected document can be reopened. Approval actions are serialized in transactions. Approved documents use separate void and replacement operations subject to document and financial constraints. Conversions respect remaining quantities and financial references.

Approval history is visible in the application. The PDF contains signature fields and available signature snapshots, without the approval log. Export requires view and export permissions. On-demand A4 exports support Thai, English and Simplified Chinese. Output locale does not change the interface language. Responses use no-store. See [render limits](deployment.md).

See the local integration coverage in [business.integration.test.ts](../apps/api/src/modules/business/business.integration.test.ts) for decisions, limits, stock movement and payment reversal behavior.
