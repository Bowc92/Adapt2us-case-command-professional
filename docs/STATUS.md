# Professional sample scope

The sample supports matter intake, name matching, a recorded human conflict decision, per-matter roles, calendar assignments, time entries, revision review, approved summary downloads and an activity log. Every plan includes seat management, permissions, intake, calendar, timekeeping, history and export. The firm administrator manages sample users and seats separately from the matter owner’s grants.

| Plan | Users | Monthly USD | Annual USD | Additional capabilities |
| --- | --- | ---: | ---: | --- |
| Essentials | 1–3 | $199.99 | $2,399.88 | Core tools |
| Professional | 4–10 | $349.99 | $4,199.88 | Versioned document review |
| Enterprise | 11+ | $500.00 | $6,000.00 | Professional tools and firm-wide reports |

Annual amounts use twelve months at the listed price. The display catalog in `web/plans.mjs` has checkout disabled. No payment is collected. A downgrade preserves prior document history. New drafts and decisions require Professional or Enterprise. The sample requires an attorney to approve the latest version before its text appears in an export.

## Local accounts and fee statements

The public invitation flow reserves seats and simulates acceptance or cancellation in the current tab. A separate loopback test mode supports persistent local usernames, passphrases, sessions, invitation codes and revocation across browsers on the same computer. It starts with one administrator and no matters. Ordinary sample mode still supports the four original personas. A seat alone cannot reveal a matter.

Client billing is separate from purchasing a software plan. All tiers can prepare sample USD fee statements for assigned matters. A staff member may prepare one and a matter attorney must approve it before download. Every line is rounded to the nearest cent. The same time cannot be reserved twice. A void restores the time and preserves the original statement in the matter. No bank, payment processor or email service is connected.

Local users can review their own recent account events and session count, end other sessions or change their test passphrase. A successful passphrase change ends every session for that user. Forgotten passphrases cannot be recovered. The optional practice launcher stores its own fictional firm in the operating system user profile.

The local administrator can choose a fictional firm name, administrator display name, seat count and billing interval at first enrollment. Existing administrators can adjust the firm name, seat count and interval in **Practice & seats**. The count includes the administrator and reserved invitations. The plan follows the seat range. Changes preserve current assignments and are recorded in seat history. The 250-seat limit applies to each batch of new seats. Larger Enterprise samples can add another batch.

## Evidence and handoff

All three plans include an evidence timeline, local file comparison and a separately reviewed index. Assigned attorneys control approval, withholding and downloads. The index includes all current approvals even when the on-screen list is filtered. Viewers cannot see the register. Firm access alone grants no matter. Only the current owner can transfer an active matter to a seated attorney already on its team. Open calendar items can move with the lead. Historical work stays with its original author.

## Limits

The sample is for evaluation only. The hosted access check does not provision a private practice. There are no emailed invitations, cross-device matter sync, paid subscriptions, client portal, protected evidence storage, external AI, external reminders, automated filings or legal determinations. A sample user’s position simulates a role. It does not verify professional credentials. The sample name lookup is a simple normalized substring comparison within one firm and cannot establish that a matter is conflict-free.

The local API uses synthetic identities and plain SQLite. It requires a distinct security and lifecycle review before any use with client information. The original Python SQLite core remains available in `case_professional/core.py` for compatibility.
