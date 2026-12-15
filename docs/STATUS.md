# Professional sample scope

The sample supports matter intake, name matching, a recorded human conflict decision, per-matter roles, calendar assignments, time entries, revision review, approved summary downloads and an activity log. Every plan includes seat management, permissions, intake, calendar, timekeeping, history and export. The firm administrator manages sample users and seats separately from the matter owner’s grants.

| Plan | Users | Monthly USD | Annual USD | Additional capabilities |
| --- | --- | ---: | ---: | --- |
| Essentials | 1–3 | $199.99 | $2,399.88 | Core tools |
| Professional | 4–10 | $349.99 | $4,199.88 | Versioned document review |
| Enterprise | 11+ | $500.00 | $6,000.00 | Professional tools and firm-wide reports |

Annual amounts use twelve months at the listed price. The display catalog in `web/plans.mjs` has checkout disabled. No payment is collected. A downgrade preserves prior document history. New drafts and decisions require Professional or Enterprise. The sample requires an attorney to approve the latest version before its text appears in an export.

## Limits

The sample is for evaluation only. No live accounts, invitations, cross-device data sync, entitlement service, payments, client portal, protected evidence storage, external AI, notifications, automated filing or legal determinations are connected. A sample user’s position simulates a role. It does not verify professional credentials. The sample name lookup is a simple normalized substring comparison within one firm and cannot establish that a matter is conflict-free.

The local API uses synthetic identities and plain SQLite. It requires a distinct security and lifecycle review before any use with client information. The original Python SQLite core remains available in `case_professional/core.py` for compatibility.
