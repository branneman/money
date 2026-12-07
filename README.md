# Money

Nightly, unattended sync of your own bank transactions into a self-hosted JSON archive, with a web app over it.

## Goal

Keep a complete archive of all transactions on your own bank accounts, across one or more banks, without daily or weekly manual work.

- **Unattended.** A nightly run fetches new and recently changed transactions. The only manual step is renewing bank consent, at most every 180 days, as PSD2 requires.
- **Complete history.** A bank's API only reaches back so far, often two years at most, so the archive is the source of truth. Nothing is ever deleted, and older years stay available after the bank stops serving them.
- **Account information only.** No payments: nothing in this project can move money, and the app never writes bank data.
- **Private.** Bank data stays in the EU and exists in production only. It never enters this repository, a developer's machine, or the context of AI tools. Development runs on synthetic data.

Around that archive:

- **Import** of files exported from a bank's website, for history the API no longer serves and for accounts it cannot reach.
- **The app** (second phase): each person logs in and sees the accounts they own, in tables and charts with filtering, sorting and grouping, with one category per transaction, assigned by ordered rules the user writes. Later it holds what the household plans, such as budgets, pots and a year plan, as data of its own. It never changes bank data.

Out of scope: payments.

## Status

Built: the archive format, the synthetic archive, the sync, with its commands `auth <bank> <consent>`, `sync`, `status` and `banks <country>`, and the import, `import <format> <file>`, and the image, which CI publishes from `main`. Of the app, the server: login, sessions, each person kept to their own accounts, strict headers, and its commands; the client's shell: a login page, themed light and dark; and categorising, with its four screens (the inbox, the transactions, the rules and the categories). An Android app around the client, sideloaded, that updates itself from GitHub releases. Not built yet: totals and charts, pots, budgets and the year plan. [docs/architecture.md](docs/architecture.md) has the build order.

## Tech stack

- **Node.js 24 LTS (≥ 24.12) and TypeScript**, in one repository of npm workspaces. Node runs `.ts` files directly by stripping types, so nothing that runs on the server is built. `tsc --noEmit` does the type-checking.
- **No runtime dependencies on the server.** The sync, the import and the app's server use only what Node ships: `fetch`, `node:crypto`, `node:fs`, `node:http`. The app's client, in the browser, uses React, bundled at build time by esbuild, and may use a few more libraries, each chosen on purpose. See [docs/architecture.md](docs/architecture.md).
- **[Enable Banking](https://enablebanking.com) API** as the licensed intermediary to each bank's PSD2 interface. Any bank it supports can be connected; nothing in the code is specific to one bank. Enable Banking is a registered account information service provider (AISP) supervised by the Finnish FIN-FSA. We use its _restricted production_ mode: free for personal use, limited to accounts linked to the application.
- **JSON files** for storage: one directory per account, one file per calendar year.
- **Dockerised**, run nightly. One image, two containers: the sync, and the app's server. See [docs/infra.md](docs/infra.md).

## Documentation

- [docs/architecture.md](docs/architecture.md): the parts and how they fit. Start here.
- [docs/archive-format.md](docs/archive-format.md): the files everything shares.
- [docs/sync.md](docs/sync.md): authorising, the nightly sync, and import.
- [docs/app.md](docs/app.md): the web app: login, sessions, lenses, the client, and its category rules.
- [docs/infra.md](docs/infra.md): how this is hosted, backed up and monitored.
- [docs/testing.md](docs/testing.md): how this is tested.
- [docs/sandbox.md](docs/sandbox.md): running the sync against the Enable Banking sandbox.
- [docs/android.md](docs/android.md): the Android app: building it, releasing it, installing it, and how it updates itself.

## Development data

This repository holds no real bank data, and the working directory never does either. There is no local production configuration and no local copy of the archive.

- **`fixtures/archive/`** is a synthetic archive in the layout [docs/archive-format.md](docs/archive-format.md) describes: two made-up banks, ten accounts, both sources, with `fixtures/config.json` beside it, which also names two invented people and the accounts each owns. The app is built against it.
- **`npm run fixtures`** produces it, deterministically. Change the generator and run `npm run fixtures`; never edit the files by hand. A test fails if the two drift apart.
- The `sync` code is developed against a fake bank in tests, and against the Enable Banking sandbox with data and state under `tmp/sandbox/`.

The synthetic `raw` shape follows Enable Banking's documented schema, not an observed bank response, and leaves optional fields null.

## Running the sync against the sandbox

The commands run against Enable Banking's sandbox, never against production, from a developer's machine. [docs/sandbox.md](docs/sandbox.md) walks through the setup: the application, `.env.sandbox`, the directories, the configuration file, and the first `auth`.

```sh
node --env-file=.env.sandbox sync/src/cli.ts banks <country>   # the bank names to configure
node --env-file=.env.sandbox sync/src/cli.ts auth <bank> <consent>   # approve at the bank, paste the address back
node --env-file=.env.sandbox sync/src/cli.ts sync              # fetch and merge, for every consent and account
node --env-file=.env.sandbox sync/src/cli.ts status            # consent expiry and last full fetch
node --env-file=.env.sandbox sync/src/cli.ts import <format> <file>   # check an exported file; --write imports it
```

`<bank>` is the bank's key in the configuration file, and `<consent>` one of the consents it lists, one per person who logs in there. Each command exits 0, or 1 with a message that says what to do.

## Running the app

```sh
npm run dev
```

The client, rebuilt whenever its source changes, and the real server over the synthetic archive and configuration, on `http://localhost:8080`, with its own data and a session secret, made on the first run, under `tmp/dev/`. There is no hot reload: after a change, reload the page. The first run copies a synthetic set of categories and rules into `tmp/dev/`, for the inbox to work through. The two invented people log in with:

| Person | Username           | Password                |
| ------ | ------------------ | ----------------------- |
| `mila` | `fx-mila-Qp2w9Lz7` | `fixture password mila` |
| `tom`  | `fx-tom-Hk4r8Vn2`  | `fixture password tom`  |

**Use Firefox or Chrome for development, not Safari.** The session cookie is `Secure` and `__Host-`, and Safari will not keep it over `http://localhost`, so it shows "Logged in, but this browser didn't keep the session". A phone can show the pages over the Mac's LAN address, but can log in only through `localhost`, for example with `adb reverse tcp:8080 tcp:8080` on Android, since a LAN address over plain http is not a secure origin. The cookie is not weakened for either.

The server's commands, which the image runs as `money <command>`:

```sh
money hash-password                            # a hash for a password, for the configuration
money rotate-session-secret                    # a new session secret: everyone is logged out
```

Both run inside the container. `hash-password` needs nothing but the repository, so on one's own machine it is `node server/src/cli.ts hash-password`. `rotate-session-secret` writes into `APP_DATA_DIR`. Changing a person's username or password is a new configuration, and is in [docs/app.md](docs/app.md).

`npm run build:client` writes the client's production build into `client/dist/`, which the image builds for itself.

## Building the Android app

A debug APK, built locally with no release key and no production address:

```sh
android/toolchain.sh       # once: the repository's own JDK and SDK
. android/loadenv.bash
cd android && ./gradlew assembleDebug
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. It is signed with the machine's debug key, which every Android install needs, and is the app `io.github.branneman.money.debug`, beside a release install, loading the development server at `http://localhost:8080`. `./gradlew installDebug` installs it on a phone connected over adb; [docs/android.md](docs/android.md) has the rest, and how a release is built.

**An install warns that esbuild's install script is not approved.** That is expected and needs no action: esbuild's binary comes from its platform package, an optional dependency, and not from the script. The image's build runs `npm ci --ignore-scripts` for the same reason.
