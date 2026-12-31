# Architecture

The whole picture on one page. Each part has its own document; this one says how they fit.

> **Status.** Built: the `shared` workspace (the archive format, merge, the normalised view, configuration), the synthetic archive, and the `sync` workspace (`auth`, `sync`, `status`, `banks`, tested against a fake bank and run once against the sandbox, and `import`, tested with made-up export files), the image CI publishes from `main`, the app's `server` (login, sessions, lenses, headers, its commands, run by the image), and the app's `client` (its shell and a login page, bundled in the image's first stage). Both run in production, and the app is reachable through the host's front door. Categorising is built (5c): the categories, a ruleset and a list of overrides per owner set, and the first four screens, the inbox, the transactions, the rules and the categories. The app has its visual identity, a look and a voice of its own ([visual-design.md](visual-design.md)). The first slices of 5d are built: a transfer between own accounts is recognised from the configuration and has no category, the group `between-us` counts money between the household's lenses, and Totals shows what each category came to per month, over twelve months and one month at a time, with its average per month (D1, D2), in calendar months until daily use (5f) brings payday periods ([app.md](app.md)). One-off marks (D5) are built too, set in Transactions and left out of Totals by a switch ([app.md](app.md)). An Android app wraps the client, outside the build order ([android.md](android.md)). The wall chart (D3) and income over time (D10) are built too, each with its own one-offs switch ([their spec](specs/2026-12-15-wall-chart-and-income.md)); income per person across the household waits on F2. Trips and what each lens moved to savings are built too: a trip document per owner set, categorised before the rules, a Trips screen, and savings accounts marked in the configuration ([their spec](specs/2026-12-17-trips-and-savings.md)). What recurs is built too, the costs that recur and the monthly amount to set aside for them ([its spec](specs/2026-12-29-what-recurs.md)). The first slice of 5e is built: pots, what each lens's savings hold, counted from every movement the archive shows, told apart in pots that fill in an order the household sets and are drawn by each transfer out of savings ([its spec](specs/2026-12-30-pots.md)). Not built yet: the rest of looking back, goals and the twelve months ahead, and daily use.

## Parts

```text
banks                      bank websites
  |                             |
  | Enable Banking API          | exported files
  v                             v
+------+                   +--------+
| sync |                   | import |
+------+                   +--------+
  |                             |
  +-------------+---------------+
                |
                v
         archive (JSON files)
                |
                | read-only
                v
         +------------+
         | app server | <----> app data: session secret,
         +------------+         categories, rules, overrides
                ^
                |
         app client, in the browser
         (or in the Android app's WebView)
```

| Part        | Does                                                                         | Document                               |
| ----------- | ---------------------------------------------------------------------------- | -------------------------------------- |
| **sync**    | Fetches booked transactions from every bank, nightly.                        | [sync.md](sync.md)                     |
| **import**  | Merges files exported by hand, for history and unreachable accounts.         | [sync.md](sync.md)                     |
| **archive** | Per-account JSON files. The only thing the parts share.                      | [archive-format.md](archive-format.md) |
| **app**     | Shows each person the accounts they own, categorised by rules; later, plans. | [app.md](app.md)                       |
| **android** | A sideloaded Android app: the client in a WebView, updating itself.          | [android.md](android.md)               |

Hosting is in [infra.md](infra.md), testing in [testing.md](testing.md).

**The app**, or the money app, does more than show the archive: budgets, pots and a year plan are coming, so it writes data of its own. What holds is narrower, and is said exactly: it never writes bank data, the archive is mounted read-only into its container, and nothing in this project can move money. Its two halves are named for where they run: the **server**, in the web container, and the **client**, in the browser.

## Who writes what

Every piece of stored data has exactly one writer.

| Data                     | Written by | Read by              | Backed up     |
| ------------------------ | ---------- | -------------------- | ------------- |
| `<account>/api/`         | sync       | server               | yes           |
| `<account>/import/`      | import     | server               | yes           |
| Session and sync state   | sync       | sync                 | no            |
| Session secret           | server     | server               | yes           |
| Categories               | server     | server               | yes           |
| Rules, per owner set     | server     | server               | yes           |
| Overrides, per owner set | server     | server               | yes           |
| One-offs, per owner set  | server     | server               | yes           |
| Trips, per owner set     | server     | server               | yes           |
| Configuration            | the host   | sync, import, server | with the host |

The session secret, the categories, the rules, the overrides, the one-offs and the trips live in `APP_DATA_DIR`, the one directory the app writes ([app.md](app.md)). The secret is written by the server's command `rotate-session-secret`, never by the server as it runs; the rest are written by the server as people save. Rules, overrides, one-offs and trips belong to an owner set, the people who own an account together, and a person reads and writes only the sets they are in. The categories are the household's, and either person may change them.

The documents stay JSON, one per kind and owner set. The measure for moving them to SQLite (`node:sqlite`, no dependency): the first action people take often that must save two documents together, or a check across documents that a single save cannot make. Trips are the nearest so far, as the first document that names transactions and categories at once, and moving date ranges into trips is the first action that saves two documents; it is ordered so that repeating it is safe, so it needs no transaction.

Two consequences:

- **The app cannot damage bank data**, and the sync cannot damage what the app writes. Neither can reach the other's files for writing.
- **Everything derived is recomputed, never stored.** The normalised view comes from `raw`; categories come from the overrides, the trips and the rules. Fixing a rule or an import format changes what is shown and rewrites nothing.

## Principles

- **The archive is the source of truth.** Banks forget: their APIs reach back a limited time. What is in the archive may exist nowhere else.
- **Never delete, never deduplicate on content.** Identity is the bank's own identifier.
- **No bank is special.** Nothing in the code or in this repository names or assumes a particular bank. Which banks and accounts are connected is configuration.
- **Fail loudly.** An unexpected response, a missing identifier or a bad configuration stops the run with a clear message. Nothing is guessed.
- **Pure core, I/O at the edges.** Merging, normalising and categorising are pure functions. The clock, the network and the filesystem are passed in.
- **Nothing on the server depends on third-party code.** See Dependencies below.

## Code layout

One repository, with npm workspaces. Each workspace is a package named `@money/<name>`.

```text
shared/     the archive format, merge, the normalised view,
            configuration, categorising. Pure functions.
sync/       the command line: auth, sync, status, import
server/     the app's server: login, sessions, lenses, its routes
client/     the app's interface, in the browser
fixtures/   the synthetic archive and its generator
android/    the Android app: a WebView around the client
docs/       this design
```

- **`shared` is the core.** Its main entry has no I/O and runs unchanged in Node and in the browser. Everything that decides what a transaction is or which category it gets lives here, once.
- **`@money/shared/node` is the one exception**, a separate entry for reading and writing an archive directory. Every Node part needs exactly that, and the browser never imports it.
- **`sync`, `server` and `client` depend on `shared`, and never on each other.**
- **Tests sit next to the code they test**, as `*.test.ts`.
- **One image is built from the repository.** The sync container runs `sync`; the web container runs `server`, which also serves `client`'s built files.

## Dependencies

The rule differs by where the code runs, because what a dependency could do differs.

| Workspace | Runs           | Can reach                                                                | Runtime dependencies                          |
| --------- | -------------- | ------------------------------------------------------------------------ | --------------------------------------------- |
| `shared`  | everywhere     | whatever its caller can                                                  | none                                          |
| `sync`    | on the server  | bank credentials, the whole archive, the network                         | none                                          |
| `server`  | on the server  | the whole archive, the password hashes, what the app writes, the network | none                                          |
| `client`  | in the browser | what the logged-in person may see                                        | other workspaces, and `react` and `react-dom` |
| `android` | on a phone     | what the logged-in person may see, through the client                    | Kotlin's standard library                     |

- **On the server, none.** Every dependency there is someone else's code running with access to bank data and an open network connection. What Node ships is enough for all three: `fetch`, `node:crypto`, `node:fs`, `node:http`. A workspace's `dependencies` may name only other `@money` workspaces, and a test enforces it.
- **In the browser, a few.** Large tables, charts and an editor are not worth building from nothing. Browser code is confined by a strict Content Security Policy: it can load nothing from, and send nothing to, anywhere but the app's own origin. Each library is still chosen deliberately and kept to a short list. The list is `CLIENT_RUNTIME_DEPENDENCIES` in `scripts/workspaces.ts`, and the dependency test fails on any library not on it; other `@money` workspaces are allowed, as on the server.
- **On a phone, Kotlin's standard library.** `android/` is a Gradle project, not an npm workspace: a WebView around the client, built with the Android Gradle Plugin. No AndroidX and no other library ships in it; every artifact its build downloads is pinned by `android/gradle/verification-metadata.xml` ([android.md](android.md)).
- **Development tools** (type-checker, linter, formatter, test runner, bundler) never run in production and never see real data. They are still added only on purpose.
- **The bundler is the one tool whose output ships.** The image build therefore takes exactly one thing from the build stage: `client`'s built files. Server code is copied into the image from the source tree, untouched by any tool.

So "no build step" holds for everything Node runs, and `client` is the one workspace that is built.

## Data protection

- **Real bank data exists in production only**, on the host and in its backups, inside the EU.
- **This repository is public and holds none of it:** no data, no credentials, no rules, no bank names, no account numbers, no export formats. Development runs on a synthetic archive.
- **Logs and job output never contain** amounts, account numbers, names or descriptions.

## Build order

Each slice gets a spec in `docs/specs/`, dated, before it is built. Once the slice has shipped the spec is history: it is kept and no longer maintained, and whatever it settled is written into the documents above.

1. **Archive format.** The workspaces, the record and layout in code, the normalised view, and fixtures regenerated to match: two banks, an imported stretch, a closed account.
2. **Sync.** `auth`, the backfill, the inbox, the nightly run, against a fake bank.
3. **Import.** Import formats and the `import` command.
4. **Image.** The container image, published by CI from `main`, so the sync and the backup run in production before the app exists. Added on 2026-10-14.
5. **The app**, split in three on 2026-11-27, so the parts with the most risk are built and reviewed before any screen depends on them. Each of 5a and 5b ends in a security review.
   - **5a. App server.** `server`, login, sessions, lenses on a placeholder route, headers, the image running it, and the infra changes written down.
   - **5b. App client.** `client`, the bundler, the shell, theming and fonts, the image's build stage, `npm run dev`. [Its spec](specs/2026-11-27-app-client.md).

   On 2026-12-02 the screens and categories became four slices, in the order [user-stories.md](user-stories.md) sets: the household's first decisions wait on knowing what the past cost, so the first screens look back, and looking back needs categories first.

   - **5c. Categorising.** Rules and the categories computed from them, the editor and the preview; categories as a list, each with a description and a group; the transaction table with filter, sort, group and search; catching up on uncategorised history; and how the app stores what people write (JSON documents). Built. Shipped on its own, so the household can catch up on its history while 5d is built.
   - **The visual identity**, between 5c and 5d, added on 2026-12-07. What the app looks like and how it talks, written down once in [visual-design.md](visual-design.md) and carried into the shell, the login, the four screens and the Android app's icon, leaving their layouts as they were, so that 5d builds its screens and first charts on it. Built. [Its spec](specs/2026-12-07-visual-identity.md).
   - **5d. Looking back.** It starts with what every total is built on: transfers between own accounts recognised from the configuration, built in a slice of its own ([its spec](specs/2026-12-14-between-own-accounts.md)) and shown on Rules as a built-in rule ([its spec](specs/2026-12-15-built-in-rule.md)), and a group for money between the household's lenses ([app.md](app.md)). Then totals per category and period with averages per month: Totals, twelve months and one month, built in calendar months until 5f ([its spec](specs/2026-12-15-totals.md)). Then one-off marks, built with a switch on Totals ([its spec](specs/2026-12-15-one-offs.md)). Then the wall chart (D3) and income over time (D10), drawn by the client's own SVG parts, each with its own one-offs switch ([its spec](specs/2026-12-15-wall-chart-and-income.md)); income per person across the household waits on F2. Then trips, a document of their own with a screen that totals each trip and each year (E5), and what each lens moved to savings in Totals (D11), both built ([their spec](specs/2026-12-17-trips-and-savings.md)). Then What recurs, built: the costs found in a lens's history, confirmed by the household, and the monthly amount to set aside for them, a document of its own ([its spec](specs/2026-12-29-what-recurs.md)). Also how complete each account's history is, and what a person may read of their partner's private accounts. It ends in a security review, since a person then reads accounts they do not own.
   - **5e. Pots and goals.** Two slices. First pots, built: the balance of each savings account, computed from every movement the archive shows, those seen only on the other person's private account included, and corrected by a check against the bank; and the pots a lens's savings are told apart in, the Irregular costs pot made of What recurs first among them, filled each month in an order the household sets and drawn by each transfer out of savings, a document per owner set ([its spec](specs/2026-12-30-pots.md)). Next, goals with a date, planned costs, expected income and the twelve months ahead, on pots that hold real money.
   - **5f. Daily use.** The period plan, headroom, budgets and the source of each cost, the money date, and periods from payday to payday. Its screens are designed before it starts, on the foundations in [visual-design.md](visual-design.md).
