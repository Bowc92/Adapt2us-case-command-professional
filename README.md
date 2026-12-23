# Case Command Professional

An ADAPT2US workspace for attorneys and law firms. [Open the sample](https://ccp.adapt2us.com/) or [compare plans](https://ccp.adapt2us.com/#plans).

**Use fictional information only.** Public changes stay in the open tab and disappear on reload. The profile selector, seats and plan changes are simulations. There is no paid activation or real firm login.

## Try the workflow

1. Create an intake under **New matter**. Record the attorney’s review to open it. A name match is only a lead for independent review.
2. Add calendar items and log work. Dates use local time. No reminders are sent.
3. Submit a draft, request revisions and record an attorney decision. Download the matter summary to see current approved documents.
4. Under **Users & seats**, create a fictional user and assign a seat. Open the matter’s **Team** tab to grant access. Switch profiles to verify what that person can see.
5. Under **Plans & pricing**, try different tiers. Release a seat before moving the initial four-user sample to Essentials. Enterprise adds the administrator’s firm totals.
6. In [Users & seats](https://ccp.adapt2us.com/#team), choose **Invite teammate** to reserve a seat for 24 hours. Try accepting or cancelling a sample invitation. The public simulation never asks for credentials.
7. In [Client billing](https://ccp.adapt2us.com/#billing), prepare a sample statement from selected billable time. A matter attorney can approve and download it or void it with a reason. The sample collects no payments and sends no invoices.

## Run locally

To hand off an active sample matter, open **Team → Manage access** and assign a seated attorney the Attorney role. Choose **Transfer lead**, select that attorney and confirm. You can move your open calendar items with the matter. The incoming owner controls matter access and can transfer the lead back. You keep your Attorney role. The matter history records the handoff.

Use Node.js 24. No package installation is required for the application or unit tests.

```sh
node server.mjs --preview
```

Open [the local sample](http://127.0.0.1:4177/). Omit `--preview` for local persistence in `local/ccp-demo.sqlite`. This server binds to loopback and fixes the synthetic identity at startup. Set `DEMO_PERSON` to `am`, `jl`, `sk` or `rd` to exercise other roles. Do not expose this server to a network. Local storage is unencrypted.

## Test accounts in separate browsers

Use `node server.mjs --accounts` instead of the other server modes. This starts an empty fictional practice on the same loopback address with a separate database at `local/ccp-accounts.sqlite`. For a new database, copy the 30-minute administrator setup code from your own terminal. Choose **Use a setup or invitation code**, enter that code, choose a fictional username and create a unique test passphrase of 15–128 characters. Restarting before enrollment replaces the setup code.

Use **Users & seats → Invite teammate**. The server displays a single-use code once. In another browser profile on the same machine, open the local sample and use that code to create a second local login. An invitation expires after 24 hours. No email is sent. Use **Team** on an individual matter to grant access. The local workspace checks for updates every five seconds. Releasing a seat ends that user's sessions. Reassigning the seat requires a fresh sign-in and restores prior matter grants.

This development mode uses local credentials and simulated subscriptions. There is no identity verification, account recovery, real subscription activation or protected client storage. Use fictional data only.

## Verify

```sh
node --test tests/workflow.test.mjs tests/plans.test.mjs tests/accounts.test.mjs tests/billing.test.mjs
python -m unittest discover -s tests -v
node tests/browser.mjs
node tests/accounts-browser.mjs
node bundle.mjs
```

Python 3.10+ runs the original independent core tests. Browser checks require Chrome and optional Playwright Core 1.56.1 (Apache-2.0). Set `PLAYWRIGHT_PATH` to the absolute path of an existing Playwright Core `index.mjs` or supply the package locally.

The build writes a static upload manifest to the ignored `local/preview.json`. It includes the approved commercial wordmark only when supplied at `local/wordmark.webp` and its SHA-256 matches. Otherwise the build uses a text label. With the exact deployed branding, `node tests/live.mjs` compares remote bytes and headers. `node tests/browser.mjs https://ccp.adapt2us.com/` runs the fictional browser exercise against the static host.

See [status](docs/STATUS.md), [architecture](docs/ARCHITECTURE.md) and [development instructions](AGENTS.md). Repository visibility does not grant a new license.
