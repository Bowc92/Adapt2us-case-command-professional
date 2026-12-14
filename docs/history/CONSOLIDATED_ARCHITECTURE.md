# Case Command Professional and historical Bowers Legal OS
**Architecture reconciliation — 2026-12-13.** Target design, not a production audit. Historical references are not competing product requirements. Current owner decisions and framework v1.1 govern.

Preserve Case Demand and Bowers Legal OS family, matter records, research/provenance, privilege and confidentiality, attorney review, role-scoped collaboration, client portal, conflicts review, timekeeping/billing and document exports. Shared legal primitives may be extracted only after review; Pro Se is separate. Recover private historical prototypes in private staging and use synthetic fixtures only in this public repo. No automatic filings or unattended legal decisions.

## Recovered architecture (Mermaid reconstruction)
```mermaid
flowchart TD
 A[Attorney or authorized firm staff] --> B[Verified firm and matter membership]
 B --> C[Confidential matter workspace]
 C --> D[Evidence and chronology]
 C --> E[Source-backed legal research]
 C --> F[Client and conflicts workflows]
 C --> G[Time and billing]
 D --> H[Draft and review]
 E --> H
 H --> I[Attorney-approved export and filing control]
```

## Historical register references
- P010 — Case Command (historical status: PARTIALLY WORKING)
- P011 — Case Command Professional (historical status: PLANNED)

These are scoped summaries and reconstructed diagrams, not a complete verbatim chat export. Retain original documents and existing repo architecture, test evidence, source, branches and licenses. Recover unavailable files in authorized private staging; never infer a source migration or current runtime readiness from this record. No production writes or paid resources. Product-owned data and independent operation take priority; use versioned authenticated adapters.
