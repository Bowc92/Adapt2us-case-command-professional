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

The diagram describes the future private service. The owner selected `ccp.adapt2us.com` for Professional. The public hostname serves a static, fictional workspace. It has no private API, authentication, payment or storage bindings.

The preview runs `web/workflow.mjs` in browser memory. All fixtures, including the role selector, are public. A simulated tier change affects only sample functionality. The browser cannot grant a real entitlement. Only the preview asset allowlist in `preview.json` and optional approved branding go into the release bundle. Paths outside the allowlist return 404.

The local Node process uses the same rules behind a loopback-only JSON API and a separate SQLite file. On each request it checks the server-selected synthetic identity, product, firm, active membership, grant period and seat. Matter access requires an additional role. Updates check the prior revision and write a change record and state in one transaction. Firm reports return aggregate counts and durations. On release, an unseated user loses access while prior assignments remain for the administrator to review. Reassigning a seat restores existing grants.

The Python prototype stays independent. Neither sample runtime imports old databases. A future hosted service must replace the synthetic identity provider, entitlement, browser state and administrator controls. Preserve separation from Pro Se and enforce all decisions on the server. Review authentication, tenant isolation, encryption, lifecycle, backups, audit, licensing, cost and deployment gates before enabling private use.

## Local account isolation

The account server binds to 127.0.0.1. A distinct SQLite application ID prevents opening account files in fixed-persona mode. Each single-use invitation reserves one seat. The server stores a digest of the code separately from the workspace. Successful enrollment consumes it and writes the new account, seat assignment and audit record in one transaction. The first local administrator uses a short-lived bootstrap code. This identifies only the holder of that local code.

Local passphrase verifiers use scrypt with a per-account salt, N=131072, r=8 and p=1. The local cookie is HttpOnly, SameSite Strict and restricted to the API path. The server looks up the session digest and checks the current seat on each workspace request. Releasing a seat removes the corresponding sessions in the same transaction. The local API uses HTTP on loopback only. Neither local account module is a public asset. These choices are for synthetic testing. See the OWASP [password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [token lifecycle guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
