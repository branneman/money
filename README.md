# Money

A household's own app over its own bank history: to see where the money actually went, to decide together what to change, and to plan the year ahead. It keeps every transaction from the household's bank accounts in an archive of its own, and puts an app on top that categorises them by rules and, later, holds the household's budgets, pots and year plan.

![Money over invented data: the inbox in each person's view, one choice that makes a rule for 81 transactions, the transactions grouped by month, one transaction opened, the rules and the categories.](https://raw.githubusercontent.com/branneman/money/demo/money.gif)

Recorded from the synthetic data, by a script, after every change to the app ([docs/demo.md](docs/demo.md)). [The same as an MP4](https://github.com/branneman/money/blob/demo/money.mp4), to send on.

## What it is for

Most of a household's money decisions wait on knowing what the past actually cost: a grocery budget, what to set aside each month for the costs that come once a year, a budget for the summer holiday, whether to spend less and on what. Money answers those first, from a year or more of history, and then helps keep to what was decided.

- **Categorising, by rules.** Every transaction gets one category, from an ordered list of rules the household writes, or by hand where a rule would be wrong. An inbox takes the uncategorised ones one at a time, a few taps each on a phone, and a single correction can categorise every similar transaction, so a year of history is caught up in bulk.
- **Looking back, in the spirit of _Your Money or Your Life_.** Totals per category and period, with averages per month, and comparisons that leave out what was marked one-off, so they show habits rather than lumps. Income per person over time. And the wall chart from the book: income and spending per period, over the years, on one chart.
- **Planning ahead.** Savings split into pots with a purpose, the next twelve months in view so the costs that come once a year are planned for rather than absorbed, budgets that start from what each category actually cost, and periods that run from payday to payday. And the plan for each period, read as a list of what is still to come or as headroom, the one number of what can still be spent before payday.
- **For two people, who look at money differently.** Each person sees the accounts they own, shared ones included; one asks for a number, the other keeps a list, and both are readings of the same plan. Private accounts are private, but not secret.
- **Calm.** No notifications, no digests, no red and no green. Money speaks like a calm, older person who states the facts in few words and judges only when asked, in British English.

Today the sync and the import keep the archive in production, and the app runs there with its first part: logging in, each person's accounts, and categorising, with its inbox, transaction table, rules and categories, in a look and voice of its own. An Android app wraps it. Looking back, pots and goals, and the plan for daily use are next, in that order ([docs/architecture.md](docs/architecture.md) has the build order). The stories and principles behind all of it are in [docs/user-stories.md](docs/user-stories.md) and [docs/ux-principles.md](docs/ux-principles.md).

## How the data gets there

The app reads an archive that two quieter parts keep complete:

- **A nightly sync** fetches new and recently changed transactions from every connected bank, through the [Enable Banking](https://enablebanking.com) API, a licensed intermediary to each bank's PSD2 interface. It runs unattended; the only manual step is renewing bank consent, at most every 180 days, as PSD2 requires. Any bank Enable Banking supports can be connected, and nothing in the code is specific to one.
- **An import** reads files exported from a bank's website, for history the API no longer reaches and for accounts it cannot reach at all.
- **The archive is the source of truth.** A bank's API reaches back only so far, often two years at most, so the archive keeps everything: per-account JSON files, one per year, never deleted and never deduplicated on content.

And around all of it:

- **Account information only.** Nothing in this project can move money, and the app never writes bank data; it writes only its own documents, such as categories and rules.
- **Private.** Bank data stays in the EU and exists in production only. It never enters this repository, a developer's machine, or the context of AI tools. Development runs on synthetic data.

## Tech stack

- **Node.js 24 and TypeScript**, in npm workspaces. Node runs `.ts` files directly, so nothing on the server is built; `tsc --noEmit` type-checks.
- **No runtime dependencies on the server.** The sync, the import and the app's server use only what Node ships. The client is React, bundled by esbuild.
- **JSON files** for the archive and for what people write in the app.
- **Docker:** one image, two containers, the nightly sync and the app's server ([docs/infra.md](docs/infra.md)).
- **Android:** a small native app, sideloaded, that holds the client in a WebView and updates itself from this repository's releases. Its APK holds Kotlin's standard library and nothing else.

## Documentation

- [docs/architecture.md](docs/architecture.md): the parts, how they fit, and the build order. Start here.
- [docs/user-stories.md](docs/user-stories.md) and [docs/ux-principles.md](docs/ux-principles.md): what the app is for, and the rules its design follows.
- [docs/visual-design.md](docs/visual-design.md): what the app looks like and how it talks.
- [docs/app.md](docs/app.md): the app: login, sessions, lenses, the client, and categorising.
- [docs/archive-format.md](docs/archive-format.md): the files everything shares.
- [docs/sync.md](docs/sync.md): authorising, the nightly sync, and import.
- [docs/android.md](docs/android.md): the Android app: building, releasing and installing it, and how it updates itself.
- [docs/infra.md](docs/infra.md): how this is hosted, backed up and monitored.
- [docs/testing.md](docs/testing.md): how this is tested.
- [docs/demo.md](docs/demo.md): the demo film above: what it shows, and how it is recorded.
- [docs/sandbox.md](docs/sandbox.md): running the sync against the Enable Banking sandbox.

## Development data

This repository holds no real bank data, and the working directory never does either. There is no local production configuration and no local copy of the archive.

- **`fixtures/archive/`** is a synthetic archive: two made-up banks, eleven accounts, both sources, from January 2019, with `fixtures/config.json` beside it, which names two invented people and the accounts each owns. The app is built against it.
- **`npm run fixtures`** produces it, deterministically. Change the generator and run it again; never edit the files by hand. A test fails if the two drift apart.
- The sync is developed against a fake bank in tests, and against the Enable Banking sandbox with data and state under `tmp/sandbox/`.

## Running the app

```sh
npm run dev
```

The client, rebuilt whenever its source changes, and the real server over the synthetic archive and configuration, on `http://localhost:8080`, with its own data under `tmp/dev/`. The first run makes a session secret, and every run copies in whichever of the synthetic categories, rules, one-offs and preferences are missing, for the inbox to work through; `npm run dev -- --fresh` replaces the copies with the fixtures' own, keeping the session secret and anything else made while developing (overrides, one-off marks), which may point at transactions that no longer exist. The client believes it is the morning after the archive's last night, 7 October 2026. There is no hot reload: after a change, reload the page. The two invented people log in with:

| Person | Username           | Password                |
| ------ | ------------------ | ----------------------- |
| `mila` | `fx-mila-Qp2w9Lz7` | `fixture password mila` |
| `tom`  | `fx-tom-Hk4r8Vn2`  | `fixture password tom`  |

**Use Firefox or Chrome, not Safari.** The session cookie is `Secure` and `__Host-`, and Safari does not keep it over `http://localhost`. A phone logs in only through `localhost`, for example with `adb reverse tcp:8080 tcp:8080` on Android. [docs/app.md](docs/app.md) has the details.

The server's commands, which the image runs as `money <command>`:

```sh
money hash-password                            # a hash for a password, for the configuration
money rotate-session-secret                    # a new session secret: everyone is logged out
```

On one's own machine `hash-password` is `node server/src/cli.ts hash-password`. `npm run build:client` writes the client's production build into `client/dist/`, which the image builds for itself.

**An install warns that esbuild's install script is not approved.** That is expected and needs no action: esbuild's binary comes from its platform package, an optional dependency, and not from the script. The image's build runs `npm ci --ignore-scripts` for the same reason.

## Running the sync against the sandbox

The commands run against Enable Banking's sandbox, never against production, from a developer's machine. [docs/sandbox.md](docs/sandbox.md) walks through the setup.

```sh
node --env-file=.env.sandbox sync/src/cli.ts banks <country>   # the bank names to configure
node --env-file=.env.sandbox sync/src/cli.ts auth <bank> <consent>   # approve at the bank, paste the address back
node --env-file=.env.sandbox sync/src/cli.ts sync              # fetch and merge, for every consent and account
node --env-file=.env.sandbox sync/src/cli.ts status            # consent expiry and last full fetch
node --env-file=.env.sandbox sync/src/cli.ts import <format> <file>   # check an exported file; --write imports it
```

`<bank>` is the bank's key in the configuration file, and `<consent>` one of the consents it lists, one per person who logs in there. Each command exits 0, or 1 with a message that says what to do.

## Building the Android app

A debug APK, built locally with no release key and no production address:

```sh
android/toolchain.sh       # once: the repository's own JDK and SDK
. android/loadenv.bash
cd android && ./gradlew assembleDebug
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`, signed with the machine's debug key. It installs beside a release build and loads the development server at `http://localhost:8080`. `./gradlew installDebug` installs it on a phone connected over adb; [docs/android.md](docs/android.md) has the rest, and how a release is built.
