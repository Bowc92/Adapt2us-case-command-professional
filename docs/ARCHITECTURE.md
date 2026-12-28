# Case Command Professional architecture
Attorney and law firm workspace: matters, client access, evidence, document workflows, time/billing, conflicts checks and collaboration. Attorney review, confidentiality, role-based matter authorization and audit required; no autonomous legal decisions or filings.

```mermaid
flowchart TD
 A[Standalone product UI] --> B[Verified identity and entitlements]
 W[Optional enterprise workspace] --> B
 B --> C[Product-specific API and policy]
 C --> D[Product-owned storage]
 C --> E[Scoped AI and integration adapters]
 E --> F[Local-first AI]
 C --> G[Audit and verification]
```

The diagram describes the future private firm service. The hosted entry at `ccp.adapt2us.com` checks product access separately. An eligible visitor sees a fictional workspace. A sample role grants no real account access.

The preview runs `web/workflow.mjs` in browser memory. All fixtures, including the role selector, are public. A simulated tier change affects only sample functionality. The browser cannot grant a real entitlement. The product bundle contains an explicit public allowlist and optional approved branding. The host adds navigation and access controls. Private account modules, credentials, databases and the development API stay outside the hosted assets.

## Matter evidence

Existing records gain an evidence list on first write. Staff and assigned attorneys can record a description and source. Viewers receive neither evidence nor its audit rows. The current attorney decision on the latest entry controls index inclusion. All writes check the matter revision. A correction keeps the previous record and decisions. Closing requires a decision on every pending entry.

The browser can calculate and compare a file fingerprint locally. Only the optional digest and manually entered fields join the record. The separate evidence export explicitly selects number, date, kind, title and description. Internal notes, source, digest, prior entries and decision comments stay outside the index. The matter summary is a separate internal export with time notes and team identifiers. It excludes evidence and review comments.

The local Node process uses the same rules behind a loopback-only JSON API and a separate SQLite file. On each request it checks the server-selected synthetic identity, product, firm, active membership, grant period and seat. Matter access requires an additional role. Updates check the prior revision and write a change record and state in one transaction. Firm reports return aggregate counts and durations. On release, an unseated user loses access while prior assignments remain for the administrator to review. Reassigning a seat restores existing grants.

The Python prototype stays independent. Neither sample runtime imports old databases. A future hosted service must replace the synthetic identity provider, entitlement, browser state and administrator controls. Preserve separation from Pro Se and enforce all decisions on the server. Review authentication, tenant isolation, encryption, lifecycle, backups, audit, licensing, cost and deployment gates before enabling private use.

## Local account isolation

Only the account server serves `account-entry.mjs` and `account.css`. The initial page marks whether setup is needed. The server separately requires a live administrator code, no previous enrollment and an untouched practice before accepting custom setup. An invitation cannot set the firm name, tier or seat count. Legacy clients without setup fields retain the previous fictional defaults. New setup settings and seat history commit in the transaction that creates the first login and consumes the code.

The server validates seats against the same catalog used for display. Updating a practice requires the current administrator, session context, confirmation and office revision. It preserves occupied seat identifiers, assignment tags and active reservations. Only vacant seats can be removed. Each save adds at most 250 new seats, with additional batches available on Enterprise. The adjusted office, change record and account event commit together. Member names, permissions and historical statements do not change during a resize.

The on-device launcher uses a dedicated user profile directory, an exclusive lock on a separate empty SQLite file, and an available loopback port. The lock prevents concurrent launches of the same practice from changing its setup code. The older local test server still uses its existing repository database and port 4177. A separate cookie name prevents simultaneous samples on different ports from overwriting each other's login. Only use these test servers in a trusted local environment.

Each account page receives an opaque tag tied to its session. The tag helps reject a stale settings form after a different browser login. Settings still require the live cookie, server header and seat. A passphrase change verifies the old passphrase and rechecks the login, assignment and credential inside the transaction. The update, revocation of the user's sessions and local audit entry commit together. The local account history records person, action and timestamp only and shows the latest five events to that user.

The account server binds to 127.0.0.1. A distinct SQLite application ID prevents opening account files in fixed-persona mode. Each single-use invitation reserves one seat. The server stores a digest of the code separately from the workspace. Successful enrollment consumes it and writes the new account, seat assignment and audit record in one transaction. The first local administrator uses a short-lived bootstrap code. This identifies only the holder of that local code.

On reassignment the server issues a new seat identifier. A stale request from a previous assignment fails even if another tab signs the same person back in. The seat identifier is a concurrency check. Session verification, product scope, firm, membership and matter permissions are still required.

Local passphrase verifiers use scrypt with a per-account salt, N=131072, r=8 and p=1. The local cookie is HttpOnly, SameSite Strict and restricted to the API path. The server looks up the session digest and checks the current seat on each workspace request. Releasing a seat removes the corresponding sessions in the same transaction. The local API uses HTTP on loopback only. Neither local account module is a public asset. These choices are for synthetic testing. See the OWASP [password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [token lifecycle guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
