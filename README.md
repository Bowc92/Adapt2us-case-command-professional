# Case Command Professional

An ADAPT2US workspace for attorneys and law firms. [Open the sample](https://ccp.adapt2us.com/) or [compare plans](https://ccp.adapt2us.com/#plans).

**Use fictional information only.** Public changes stay in the open tab and disappear on reload. The profile selector, seats and plan changes are simulations. There is no paid activation or real firm login.

## Try the workflow

1. Create an intake under **New matter**. Record the attorney’s review to open it. A name match is only a lead for independent review.
2. Add calendar items and log work. Dates use local time. No reminders are sent.
3. Submit a draft, request revisions and record an attorney decision. Download the matter summary to see current approved documents.
4. Under **Users & seats**, create a fictional user and assign a seat. Open the matter’s **Team** tab to grant access. Switch profiles to verify what that person can see.
5. Under **Plans & pricing**, try different tiers. Release a seat before moving the initial four-user sample to Essentials. Enterprise adds the administrator’s firm totals.

## Run locally

Use Node.js 24. No package installation is required for the application or unit tests.

```sh
node server.mjs --preview
```

Open [the local sample](http://127.0.0.1:4177/). Omit `--preview` for local persistence in `local/ccp-demo.sqlite`. This server binds to loopback and fixes the synthetic identity at startup. Set `DEMO_PERSON` to `am`, `jl`, `sk` or `rd` to exercise other roles. Do not expose this server to a network. Local storage is unencrypted.

## Verify

```sh
node --test tests/workflow.test.mjs tests/plans.test.mjs
python -m unittest discover -s tests -v
node tests/browser.mjs
node bundle.mjs
```

Python 3.10+ runs the original independent core tests. Browser checks require Chrome and optional Playwright Core 1.56.1 (Apache-2.0). Set `PLAYWRIGHT_PATH` to the absolute path of an existing Playwright Core `index.mjs` or supply the package locally.

The build writes a static upload manifest to the ignored `local/preview.json`. It includes the approved commercial wordmark only when supplied at `local/wordmark.webp` and its SHA-256 matches. Otherwise the build uses a text label. With the exact deployed branding, `node tests/live.mjs` compares remote bytes and headers. `node tests/browser.mjs https://ccp.adapt2us.com/` runs the fictional browser exercise against the static host.

See [status](docs/STATUS.md), [architecture](docs/ARCHITECTURE.md) and [development instructions](AGENTS.md). Repository visibility does not grant a new license.
