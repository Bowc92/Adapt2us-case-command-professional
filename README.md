# Case Command Professional

An ADAPT2US workspace for attorneys and law firms. [Open Professional](https://ccp.adapt2us.com/) or [compare plans](https://adapt2us.com/ccp/#pricing).

**Use fictional information only.** The hosted entry checks access before opening the sample. Edits stay in the open tab and disappear on reload. The profile selector, seats and plan changes are simulations. No confidential firm storage or paid activation is connected.

## Try the workflow

1. Create an intake under **New matter**. Record the attorney’s review to open it. A name match is only a lead for independent review.
2. Add calendar items and log work. Dates use local time. No reminders are sent.
3. Submit a draft, request revisions and record an attorney decision. Download the matter summary to see current approved documents.
4. Under **Users & seats**, create a fictional user and assign a seat. Open the matter’s **Team** tab to grant access. Switch profiles to verify what that person can see.
5. Under **Plans & pricing**, try different tiers. Release a seat before moving the initial four-user sample to Essentials. Enterprise adds the administrator’s firm totals.
6. In [Users & seats](https://ccp.adapt2us.com/#team), choose **Invite teammate** to reserve a seat for 24 hours. Try accepting or cancelling a sample invitation. No invitation email is sent.
7. In [Client billing](https://ccp.adapt2us.com/#billing), prepare a sample statement from selected billable time. A matter attorney can approve and download it or void it with a reason. The sample collects no payments and sends no invoices.

## Review a sample matter

Open **Hayes v. Northline → Evidence**. Select a source, review its description and choose **Approve for index** or **Withhold**. Use **Preview index** to check every approved entry and download the text or JSON. A correction requires a fresh decision. To change an approved entry, withdraw approval first. Previous downloads cannot be recalled.

The optional file comparison calculates a SHA-256 fingerprint on the device for fictional files up to 8 MB. The register keeps the fingerprint and the text you enter. It does not upload or save the file or its name. A matching fingerprint compares contents only. It cannot establish a source's identity or the authenticity of a document.

On **Calendar**, a matter attorney can download the open items as an iCalendar file. Private labels are the default. Include titles only if appropriate. Dates use local time. Check them independently after import.

To hand off an active sample matter, open **Team → Manage access** and assign a seated attorney the Attorney role. Choose **Transfer lead**, select that attorney and confirm. You can move your open calendar items with the matter. The incoming owner controls matter access and can transfer the lead back. You keep your Attorney role. The matter history records the handoff.

## Run locally

Use Node.js 24. No package installation is required for the application or unit tests.

```sh
node server.mjs --preview
```

Open [the local sample](http://127.0.0.1:4177/). Omit `--preview` for local persistence in `local/ccp-demo.sqlite`. This server binds to loopback and fixes the synthetic identity at startup. Set `DEMO_PERSON` to `am`, `jl`, `sk` or `rd` to exercise other roles. Do not expose this server to a network. Local storage is unencrypted.

## Test accounts in separate browsers

Use `node server.mjs --accounts` instead of the other server modes. This starts an empty fictional practice on the same loopback address with a separate database at `local/ccp-accounts.sqlite`.

1. For a new database, choose a fictional firm name and administrator display name. Choose a plan or enter the number of seats, including the administrator. Check the monthly or annual firm price and select **Continue**. The plans are simulations and no payment is collected.
2. Copy the 30-minute administrator setup code from your own terminal. Enter it, choose a fictional username and create a unique test passphrase of 15–128 characters. Restarting before enrollment replaces the setup code.
3. To change the firm name, interval or seat count later, open your profile and choose **Practice & seats**. The administrator can add up to 250 seats in a single save. Enterprise allows additional batches. Shrinking removes only vacancies. Release assigned seats or cancel outstanding invitations yourself if necessary. Review the feature changes before confirming. The seat history records the change.

Use **Users & seats → Invite teammate**. The server displays a single-use code once. In another browser profile on the same machine, open the local sample and choose **Use an invitation code** to create a second local login. An invitation expires after 24 hours. No email is sent. Use **Team** on an individual matter to grant access. The local workspace checks for updates every five seconds. Releasing a seat ends that user's sessions. Reassigning the seat requires a fresh sign-in and restores prior matter grants.

Open your profile and choose **Sign-in settings** to review the last five account events, see the session expiry or end your other sessions. Changing your test passphrase requires the current passphrase and signs you out everywhere. Other users keep their sessions.

This development mode uses local credentials and simulated subscriptions. There is no identity verification, forgotten-passphrase recovery, real subscription activation or protected client storage. Use fictional data only.

## Run a separate practice from your user profile

Run `node practice.mjs` and open the local address printed in the terminal on this computer. It uses an available port which can change between launches. Use the same address in both browser profiles. On Windows the launcher also opens the default browser. Set `CCP_NO_OPEN=1` to skip browser launch. Use the same first-account steps above. Keep the terminal open while using the practice. Press Ctrl+C to stop it.

The unencrypted file is `%LOCALAPPDATA%\ADAPT2US\Case Command Professional\Practice\practice.sqlite` on Windows or `~/.local/share/ADAPT2US/Case Command Professional/Practice/practice.sqlite` on other systems. Reopening the practice keeps users and seats. This database is separate from the repository, browser preview and `--accounts` sample.

## Verify

```sh
node --test tests/*.test.mjs
python -m unittest discover -s tests -v
node tests/browser.mjs
node tests/evidence-browser.mjs
node tests/accounts-browser.mjs
node tests/local-settings-browser.mjs
node tests/firm-setup-browser.mjs
node bundle.mjs
```

Python 3.10+ runs the original independent core tests. Browser checks use Chrome and [Playwright Core](https://github.com/microsoft/playwright) 1.62.1 (Apache-2.0). Set `PLAYWRIGHT_PATH` to an existing Playwright Core `index.mjs` or supply the package locally. For the sample and evidence suites, set `CCP_BROWSER` to `msedge` or `webkit` to run the corresponding installed browser.

The build writes a static manifest to the ignored `local/preview.json`. It includes the approved commercial wordmark only when supplied at `local/wordmark.webp` and its SHA-256 matches. Otherwise it uses a text label. The hosted release adds branded navigation and access controls separately. Never deploy the local bundle over that service. Run `node tests/live.mjs` after building to check the public entry, unchanged module bytes and restricted local paths. The hosted HTML and navigation require separate release checks. Run interactive tests locally.

See [status](docs/STATUS.md), [architecture](docs/ARCHITECTURE.md) and [development instructions](AGENTS.md). Repository visibility does not grant a new license.
