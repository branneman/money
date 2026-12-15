# The app

A web app over the archive, for the people it belongs to: tables and charts with filtering, sorting and grouping, rule-based categories, and later budgets, pots and a year plan. Each person sees the accounts they own, and no others.

It is two workspaces: `server`, which runs in the web container, and `client`, the interface that runs in the browser. Both use `shared` for the normalised view and the validators. Categorising runs in the browser in 5c, from the same `shared` code the server will use for readers in 5d, so the two can never disagree about a category.

Built: the server, with its configuration, login, sessions, lenses, headers and commands, and the documents people write; the client's shell, with a login page; and categorising, with its four screens: the inbox, the transactions, the rules and the categories, and a transfer between own accounts recognised from the configuration, which has no category; and the first screens of looking back: Totals, what each category came to per calendar month, over twelve months and one month at a time, and one-off marks, which Transactions sets and filters and Totals can leave out. Not built yet: the rest of looking back (the wall chart, income over time), pots, budgets and the year plan. [architecture.md](architecture.md) has the build order.

## Boundaries

- **It never writes bank data.** The archive is mounted read-only into its container, so this is enforced by the mount and not by the code.
- **It never talks to a bank.** It has no bank credentials and no session, and refuses to start beside either. See "Kept apart from the sync".
- **It writes in one directory, `APP_DATA_DIR`,** and nowhere else. The session secret lives there, with the categories, the rules and the overrides, and what people write in the app after that. The sync never mounts it.
- **Nothing in this project can move money.** Account information only.
- **It reads the normalised view only**, never `raw`. See [archive-format.md](archive-format.md).

## Settings

From the environment, every problem reported at once, by name and never with a value, as the sync does ([sync.md](sync.md)):

| Variable       | Holds                                                                          |
| -------------- | ------------------------------------------------------------------------------ |
| `CONFIG_PATH`  | The configuration file.                                                        |
| `DATA_DIR`     | The archive, mounted read-only. Must exist.                                    |
| `APP_DATA_DIR` | What the app writes. Must exist and be writable.                               |
| `CLIENT_DIR`   | The client's built files. Must exist and hold `index.html`.                    |
| `PORT`         | The port to listen on. The image sets it.                                      |
| `REVISION`     | The commit the image was built from, for the version route. The image sets it. |

- **No directory is ever created.** A missing mount is an error at start, never an empty archive.
- **No bank credential may be present.** Any `EB_*` variable, or `STATE_DIR`, stops the server at start, naming the variable and nothing else. An empty one counts too. See "Kept apart from the sync".
- **The server needs no bank credentials**, and refuses nothing for their absence. `.env.example` documents its variables in a section of their own.

## The configuration

The server reads the same file as the sync ([sync.md](sync.md)), through `shared`'s one validator, so the two can never disagree about what a valid file is. Two parts of it are the server's:

- **`people`**: one entry per person, keyed by a short readable name such as a first name. The key is what `owners` refers to and what the app shows; it is never typed to log in. Each entry holds a `username` and a `password` hash, and nothing else.
- **`owners`** on an account: the people who may see it, by their key. One owner makes it private to that person; two make it shared.

For the server both are required. `people` must name at least one person, and every account, closed ones included, must name at least one owner, so an account nobody may see, or one everybody sees because nobody said otherwise, cannot happen by accident. Every password must be a hash `money hash-password` made, at parameters this server accepts (see Login). Anything else stops the server at start, with every problem named.

**Messages name a person by position**, as `people, entry 2`, never by key or username. A key is a first name, and a username is half a login.

## Routes

| Route                       | Who       | Answers                                                                                              |
| --------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `GET /health`               | anyone    | `{"status":"ok"}`; `503` `{"error":"unavailable"}` while the configuration or the secret is invalid. |
| `GET /version`              | anyone    | `{"revision":"<commit>"}`.                                                                           |
| `POST /api/login`           | anyone    | `204` and a session cookie; `401`; `429` with `Retry-After`; `503` while the queue is full.          |
| `POST /api/logout`          | logged in | `204`, and the cookie cleared.                                                                       |
| `GET /api/session`          | logged in | The person's name, the account keys they may see, and their CSRF token. `401` otherwise.             |
| `GET /api/data`             | logged in | Everything the browser needs for the person, below. `503` while a document it needs is unreadable.   |
| `PUT /api/categories`       | logged in | Replaces the categories, given the version it was based on.                                          |
| `PUT /api/rules/<set>`      | a member  | Replaces the owner set's rules, given the version.                                                   |
| `POST /api/overrides/<set>` | a member  | Sets and clears overrides in one change, given the version.                                          |
| `POST /api/one-offs/<set>`  | a member  | Marks and unmarks one-offs in one change, given the version.                                         |
| `PUT /api/preferences`      | logged in | Replaces the person's own preferences, given the version.                                            |
| `GET` anything else         | anyone    | A file from `CLIENT_DIR`, or `index.html` for a path without an extension.                           |

- **Anything under `/api/` that is not a route is `404`**, never the client's `index.html`. Any method a route does not take is `405`, with `Allow`.
- **Request bodies are JSON, and small.** A `POST` or `PUT` without `Content-Type: application/json` is `415`; a body over 4 KiB is `413`, and over 512 KiB for the five writes of documents. Both close the connection, as a cross-site `403` does: the body was never read, so nothing more on that connection can be trusted.
- **A request Node cannot parse** is answered `400`, one that took too long to arrive `408`, and one whose headers overflow `431`, each with the security headers, and logged by its own fixed line only. A client's own reset is neither answered nor logged.
- **A failure nobody expected** is a `500` with `{"error":"failed"}`, logged as `failed <ErrorClass>` and nothing else. The server keeps serving.

### The person's data

`GET /api/data` answers with the person's key, their lenses (each owner set they are a member of and that has an account: its key, its members and its accounts), the normalised transactions of those accounts, the IBAN of each of those accounts that has one (`accountNumbers`, by account key), `otherAccounts` (for each account outside the person's lenses whose owners each share an owner set with them and whose IBAN already reaches them: its key, its owners and its IBAN, compact; none for an account with no IBAN), the categories, and for each lens its rules, its overrides and its one-offs (`oneOffs`), and the person's own preferences, each document with its version. The IBANs let the browser recognise a transfer between own accounts, and let a transaction's sheet name a transfer between any of the person's accounts; the two together let every screen name a payment to or from any of the household's accounts by its key. Only an account whose number already reaches the person is sent: a number on a transaction in their lenses, or in a rule of their sets. The key and the owners are what is new; an account whose number they have never seen is not sent, nor is its existence revealed. The archive is read through `@money/shared/node`, cut to the person's accounts before anything is sent.

- **It is compressed with gzip** when the request accepts it, with `Vary: Accept-Encoding`, and is `no-store` like every API answer. No secret travels in it: the CSRF token stays in `/api/session`, since anyone can put text of their choosing into a transaction's description by sending a cent.
- **A document that is unreadable makes it `503`**, whole, rather than leave a lens without its rules.

### Writing documents

In order, a write is checked for: same origin (`403`); a session (`401`); a JSON body within the limit (`415`, `413`, `400`); the CSRF token (`403`); the set (`404`); the categories being readable (`503`); the shape of what was sent (`400` with the list of problems); and then the save.

- **The session comes before the body**, so nobody who is signed out can make the server read up to 512 KiB. That `401` is given before the body is read, so it closes the connection, as a cross-site `403` does.
- **The set** is the path's key, URL-decoded. It must be well formed and be a set of the person's with accounts. Any other, one that exists or not, is `404`, exactly as an unknown path is.
- **Every save attempt that gets past the categories logs one line**, `document kind=<kind> outcome=<saved|stale|invalid> version=<n>`, never two: a shape refused at the route logs `invalid` with the version stored now (0 when there is none, or it cannot be read), just as a refusal inside the queue does.
- **A save answers** `200` with the document as now stored; `409` with the current document when the version was stale; `400` with the problems when it does not validate; `503` when the stored document is unreadable.
- **The server sets `by` and `at`** of an override and of a one-off, and the new version of every document.

### Static files

Served only from inside `CLIENT_DIR`. A path is decoded once, and is `404` when it:

- escapes the directory, names a dotfile, holds a NUL or a backslash;
- has a segment over 255 bytes, or resolves to a path over 1024 bytes, so a long path is not found rather than a failure anyone can provoke;
- ends in a slash, other than `/` itself;
- names anything but a regular file. A directory is `404`, and there are no listings;
- has an extension the server does not serve. It serves the types a built client holds: HTML, scripts, styles, source maps, JSON, fonts, images, text and the web manifest.

Files under `assets/` whose names carry a content hash, as the bundler writes them (`<name>-<8 capitals and digits>.<ext>`), are cached for a year as immutable; everything else, `index.html` and a hash-shaped name anywhere but `assets/` included, is `no-cache`, so the client's build emits its hashed files into `assets/`.

**The server refuses to start when `CLIENT_DIR` holds no `index.html`**, as a regular file, so an image or a checkout without a built client fails at start, rather than serving `404` for every page.

## Login

- **One account per person**, from `people`. No sign-up, no password reset: a new entry in the configuration is how a username or password changes (below).
- **A login is a username and a password**, and the username is looked up among the `username` fields, never the keys. It is compared exactly, case and all, with nothing trimmed, and in constant time across every person. Usernames are generated and filled in by a password manager, so nothing about one is forgiven.
- **Usernames are generated like passwords**: 1 to 64 characters of letters in either case, digits, `-`, `_` and `.`, and no two people share one. They are stored as they are, not hashed: whoever has the file already has the hashes to attack offline, and a username adds nothing to that.
- **Hashes are scrypt from `node:crypto`**, with N = 2¹⁷, r = 8, p = 1 (128 MiB, about a quarter of a second), a 16-byte random salt and a 32-byte key. Stored as `scrypt$N=131072,r=8,p=1$<salt>$<key>`, standard base64 without padding, so the parameters can be raised later without breaking a stored hash. Argon2id is in Node 24 but still experimental; scrypt is not.
- **A hash is accepted only if scrypt can derive it.** N a power of 2 and at least 2¹⁷, r at least 8, p from 1 to 16, a 16-byte salt, a 32-byte key, and memory, 128·r·(N + 2) + 128·r·p bytes, within 256 MiB. A weaker or unusable hash stops the server at start, rather than failing at a login.
- **Compared with `timingSafeEqual`.** A username nobody has is checked against a fixed dummy hash, so an unknown username takes as long as a wrong password. Both answer the same `401` with the same body. **When stored hashes are raised to new parameters, raise `DUMMY_HASH` and `SCRYPT` in `server/src/auth/password.ts` with them**, or a wrong password for that person takes longer than an unknown username, and the difference tells the two apart.
- **One check at a time.** Logins queue for the hash, so a burst cannot hold more than 128 MiB at once. At most 8 wait; beyond that the answer is `503` until the queue drains.

### `money hash-password`

Prints a hash for a password read from the terminal without echo, asked twice. The prompts and every message go to standard error, and standard output holds the hash alone, so it can be captured. When its input is not a terminal it reads one line, for tests and scripts. It refuses a password under 12 characters. It needs no configuration, so it runs anywhere the repository does: `node server/src/cli.ts hash-password`.

## Rate limiting

- **Five failed logins per username in fifteen minutes**, then `429` with `Retry-After` until the window ends, for that username only. The window is fixed from the first failure. A success clears the count.
- **Every username typed is counted, whether anyone has it or not.** One nobody has is locked out after five failures exactly as a real one is, so the answers never tell the two apart.
- **No cap across usernames.** With every one counted, it would protect nothing more, and it would let anyone lock both people out at once.
- **A username over 64 characters** is refused with `401` before it is checked or counted.
- **Counted in memory, and bounded by the hash.** A username is counted only after its hash is checked, and checks run one at a time, so a window can hold only as many as a quarter-second check allows in fifteen minutes: a few thousand. A restart resets the counts.
- **Exact under concurrency.** A locked username never joins the queue. The limit is checked again inside the queue, just before the hash, and a failure is recorded right after its hash, so a username that locks while its logins wait gets no further checks. A `429` or a `503` counts nothing.
- **The client's address is not used.** Behind the front door it would come from a header, and trusting it would mean trusting the header.
- **Accepted on 2026-11-28:** someone who knows a username can keep that one person locked out, five tries every fifteen minutes. Usernames are generated like passwords and never shown, a device already logged in stays logged in for its seven days, and the login page says when to try again. If it ever happens, counting per name and per client address is the answer, with the front door's header trusted on purpose.

## Sessions

- **A signed cookie, nothing stored on the server.** It holds the person's key (never the username) and the time of login, and an HMAC-SHA256 over them.
- **Seven days from login, then it ends.** No renewal on use: logging in again is a password manager's autofill. The cookie's `Max-Age` says the same, and the server checks the time itself against its clock. A login time in the future is refused.
- **`__Host-session`**: `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, and no `Domain`. Without `Domain` the browser sends it back only to the exact host that set it: not a parent domain, not a sibling, not a subdomain below it. The `__Host-` prefix makes the browser refuse the cookie unless all of that holds, which also keeps a sibling site from planting one of the same name. A request that carries two cookies of that name is refused rather than picked from.
- **The signing key is derived per person**: HMAC-SHA256 of the secret, that person's username and their stored hash. Changing a person's username or password ends that person's sessions; rotating the secret ends everyone's. A person removed from `people` is logged out on their next request.
- **Logout clears the cookie on that device.** A cookie copied elsewhere stays valid until it expires or the secret is rotated, which is the cost of storing nothing, and why the lifetime is short. Logging one person out everywhere is changing their password.

## The session secret

- **A file, `APP_DATA_DIR/session-secret`**: 32 random bytes, base64, a trailing newline, mode `0600`.
- **`money rotate-session-secret`** writes a new one, by a temporary file and a rename. A stale temporary file is removed first, so the file is always created with its mode. It needs only `APP_DATA_DIR`. The `docker exec` around it names the container, and lives in infra's runbook.
- **The server re-reads it when it changes**, so a rotation logs everyone out at once without a restart.
- **No file, or one that is not 32 bytes of base64, stops the server at start** with a message that names `money rotate-session-secret`. The server never makes one up. A file that goes bad while it runs makes `/health` and every request that needs a session answer `503`, until it is fixed: it fails closed.
- **Backed up with `APP_DATA_DIR`.** That backup holds the categories, rules and overrides, and the archive's backup holds every transaction, so a secret in it adds nothing an attacker with the backup lacks. Restoring an old secret revives only sessions younger than seven days.

## Cross-site requests

Anything that changes state is a `POST` or a `PUT` with a JSON body, and is refused with `403` unless:

- the `Origin` header is in canonical form, as `new URL(origin).origin` would write it, over `http` or `https`, with a host, and names the request's own `Host`. Userinfo, a path, uppercase and `null` are refused;
- `Sec-Fetch-Site`, when the browser sends it, is `same-origin`;
- and, for everything but login, an `X-CSRF-Token` header holds the person's token: an HMAC of their session cookie, under their signing key, handed out by `GET /api/session`.

`SameSite=Strict` is kept, but not relied on: the host serves other apps, and if they share a registrable domain they are the same _site_, so `SameSite` would not stop a request from one of them. The custom header and the JSON content type also mean a cross-origin page cannot send the request without a preflight, which the server never answers.

The host check relies on the front door passing the original `Host` through ([infra.md](infra.md)). Were the `Host` rewritten, every login through it would be refused with `403`.

## Lenses

- **A person may see the accounts that name them in `owners`.** Their sets are worked out on every request from the configuration in use, so taking an account away needs no restart and no logout.
- **A lens is an owner set** the person is a member of that has at least one account (see Categories). A set with only the person in it is "Mine", and a set with others in it is "Ours". With one lens, the switch is not shown. The client keeps the chosen lens on the device.
- **The server cuts the view before it leaves the server.** Nothing outside a person's sets is ever sent to their browser, so whatever the browser later filters or groups is already only theirs. Rules, overrides and one-offs are cut the same way: a person never receives a set's documents unless they are a member. The one exception is the key, owners and number of the other accounts described under [the person's data](#the-persons-data), and nothing of their transactions, rules, overrides or one-offs.
- **Reading a partner's private accounts is decided, not built.** In 5d, an account gains readers besides its owners, and a reader's view includes it. See F2 in [user-stories.md](user-stories.md).
- **Asking for an account outside the set is `404`**, the same answer as for an account that does not exist, so a person learns the key of another person's account only when its number already reaches them.

## Reloading

The configuration file is replaced by a rename on the host ([infra.md](infra.md)), and the server has to see that without a restart for a removed person or owner to take effect. So for the configuration and for the secret, it looks at the file's identity (inode, modification time and size) on every request, and reads it again when that changed.

- **A new file that fails validation is not used.** The server fails closed: `/health` answers `503`, every request that needs the file answers `503`, and one line says the configuration, or the secret, is invalid, without its contents. One line per change of the file, not one per request.
- **An unreadable file is tried again on every request**, because permissions can be fixed without changing its identity.
- **A valid file puts everything right** on the next request.

## Headers

On every response, the `400`, `408` and `431` answered below the router included:

| Header                         | Value                                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Content-Security-Policy`      | `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` |
| `X-Content-Type-Options`       | `nosniff`                                                                                                                                                                                        |
| `Referrer-Policy`              | `no-referrer`                                                                                                                                                                                    |
| `Cross-Origin-Opener-Policy`   | `same-origin`                                                                                                                                                                                    |
| `Cross-Origin-Resource-Policy` | `same-origin`                                                                                                                                                                                    |
| `Permissions-Policy`           | every powerful feature off, each by name: camera, microphone, geolocation, payment, USB and the rest                                                                                             |
| `X-Frame-Options`              | `DENY`, for browsers older than `frame-ancestors`                                                                                                                                                |

And on every `/api/` response, `/health` and `/version`, `Cache-Control: no-store`. HSTS is the front door's ([infra.md](infra.md)).

**The Content Security Policy is what makes browser libraries acceptable**, so loosening it is a design change, not a fix. No inline script and no inline `<style>` is allowed: a library that needs either is not used. Styles set by script through the DOM are not affected.

## Logging

- **One line per request**: `request method=<method> route=<pattern> status=<n> ms=<n>`. The route's pattern, such as `/api/rules/:set`, never its path.
- **Events are fixed texts** from the server's own code: `login ok`, `login refused`, `login limited`, `login queue full`, `document kind=<kind> unreadable`, `document kind=<kind> outcome=<outcome> version=<n>`, `configuration invalid, refusing requests`, `session secret invalid, refusing requests`, `malformed request refused`, `request timeout`, `headers too large`, `failed <ErrorClass>`.
- **The startup line** is `serving port=<n> revision=<commit> people=<n> accounts=<n>`.
- **A document's line names its kind** (`categories`, `rules`, `overrides`, `one-offs` or `preferences`), its outcome (`saved`, `stale` or `invalid`) and its version, and never the set's key, which is made of first names, nor anything from the document.
- **Never** a username, a person's key, a password, a hash, a cookie, a token, a request body or anything from the archive, here as everywhere. The leak test holds the server to this ([testing.md](testing.md)).

## Kept apart from the sync

The server must never be able to reach a bank, and the sync must never be reachable from the internet, even with the server compromised: code running as the server, with everything the server's container holds. Most of that is the host's declaration ([infra.md](infra.md)), not this code, so this says what each side guarantees.

**What a compromised server holds.** The archive, read-only, for both people; the configuration, read-only, with the password hashes in it; the session secret. With those it can read and send out bank data, which is why the archive's mount and the lens are not the last line. What it does not hold:

- **No Enable Banking credentials.** Every call to Enable Banking is signed with the application's private key, and the bank session is in the sync's state. The web container gets neither: no `EB_*` variable, no state volume. The sync's code is in the image too, but without the key and the session it cannot sign a request or name a session.
- **A tripwire in the server.** `money serve` refuses to start when any `EB_*` variable or `STATE_DIR` is in its environment. That catches the likeliest mistake on the host: a web container given the app's one shared environment file, which holds the key. The image sets neither `DATA_DIR` nor `STATE_DIR` for the same reason: the web container inherits the image's environment.
- **No path to the sync.** The sync container listens on nothing, and its commands are run by the host. Nothing the server can write is read by the sync: the archive and the configuration are mounted read-only into the web container, and the sync never mounts `APP_DATA_DIR`.
- **No more than a non-root process gets.** The container runs as uid 1000, and infra hardens it further ([infra.md](infra.md)).

## Commands

`money` sends `serve`, `hash-password` and `rotate-session-secret` to `server/src/cli.ts`, and everything else to the sync. Each exits 0, or 1 with a message that says what to do; an unknown command prints the sync's usage, and no command prints it and the server's.

| Command                 | Does                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `serve`                 | Checks the settings, the directories, the configuration and the secret, then serves. |
| `hash-password`         | Prints a password hash for the configuration. See Login.                             |
| `rotate-session-secret` | Writes a new session secret, logging everyone out.                                   |

`server/src/cli.ts` is the server's only edge, as `sync/src/cli.ts` is the sync's: it supplies the environment, the clock, the filesystem, the terminal and the port, and is not run by any test.

## Changing a username or password

1. Generate the new username or password in the password manager.
2. For a new password, run `node server/src/cli.ts hash-password` on your own machine, and paste the password when asked.
3. Put the username, or the printed hash, in the person's entry in the configuration in infra's vault, and deploy the configuration as infra's runbook says.
4. Nothing else. The server sees the new file without a restart, and that person's sessions end, because their signing key is derived from their username and their hash. The other person stays logged in.

## Storing what people write

What people write in the app is kept as small JSON documents in `APP_DATA_DIR`, each with its own version, so that two people editing different documents never conflict. Budgets, pots and a year plan will join them as documents of their own. What would change this to SQLite, which Node ships as `node:sqlite`, is a model that turns out relational, or a change that must save several things together. Nothing in categorising needs either.

- **The server is the only writer.** It puts every write in one queue, and writes by temporary file and rename.
- **Every save is the whole document and names the version it was based on.** It is written as the next version, or refused as stale, and then nothing is lost. Two people editing at once is the normal case, not an edge case.
- **Files are `0600`, and the directories made for them `0700`.** `rules/`, `overrides/`, `one-offs/` and `preferences/` are created on the first write that needs them. `APP_DATA_DIR` itself is never created.
- **A missing file is the empty document at version 0.** A file that exists but fails its checks, or cannot be read, answers `503` to every request that needs it, is logged once per change of the file, and is never repaired or overwritten.
- **The store never writes a file it would refuse to read.** It runs what it is about to write through the same parser that reads files.
- **All of it is private data.** The documents hold names of people, shops and employers. They are backed up with `APP_DATA_DIR` ([infra.md](infra.md)) and never belong in this repository.

The documents are `categories.json`, per owner set `rules/<set>.json` and `overrides/<set>.json` and `one-offs/<set>.json`, and per person `preferences/<person>.json`. The categories, rules, overrides and one-offs are described below.

### Preferences

What one person has chosen for themselves, kept on the server so their phone and their laptop agree: for now, for each of their lenses, the account the transactions screen opens on.

```json
{ "version": 1, "defaultAccounts": { "mila": "bnka-personal", "mila+tom": "bnka-joint" } }
```

- **A lens without a default opens on every account**, and so does one whose default account has since left the lens, as a change to the configuration can make happen. The browser leaves such a default out of its next save.
- **A save may name only the person's own lenses, and each only with one of its accounts**; anything else is `400`. Nobody else's preferences are read or written, and only the person's own reach the browser.

## Categories

Every transaction is either between own accounts, and has no category ([below](#between-own-accounts)), or has exactly one category, so the totals per category add up to the whole of what is not between own accounts. The category is not stored on the transaction. It is worked out from the configuration, the overrides and the rules, every time.

```text
category = nothing, if the transaction is between own accounts
           otherwise the override for the transaction, if there is one
           otherwise the category of the first rule, in the ruleset of the
           transaction's account, that matches it
           otherwise "uncategorised"
           where a rule or an override whose category is deleted is skipped,
           as if it were not there
           then, if that category is merged, the one it was merged into
```

- **Rules are an ordered list.** The first match wins. The order is Date ranges, then Between us, then Common, and each rule's place is worked out from the rule itself: a rule with a from or a to date is a Date range, otherwise a rule whose counterparty account is one of the household's accounts is Between us, and any other is Common. Between us keeps the household's order, and exceptions are made there, never in Common. Every save writes the list in that order, so any save sorts an older list, and the moves that causes are in its preview. On such a list every preview with moves says so under them, the editor's and its deletion's, the dated rule's and the inbox's: "Saving also puts the rules in the order the tabs describe, which moves these. “Put in order” on Rules does only that, on its own." A list stored in an older order, one where a rule is stored above a rule of a band that comes before its own (a Common rule above a Between us rule or a Date range, or a Between us rule above a Date range), also says so on the Rules screen, in one line above the tabs on every tab, though not while a rule is edited: "Put in order" opens a sheet, on a laptop as on a phone. It reads "Between us is checked first, then Common, then Date ranges, which take over on their days. Each rule keeps its place within its tab.", then, for each tab with rules that move, in that order, "1 Between us rule is now checked before Common:" or "n Date ranges now take over on their days:" over the rules' titles, one a line, since a name can hold a comma. Then it shows what changes as an edit does (the moves, and every transaction whose category changes), and saves only on its own "Put in order"; Cancel, Escape and Back close it without saving. Once saved, the screen says "Rules put in order: n moved." and how many transactions changed category, and the line is gone. It saves like any edit, so the other person's newer version is shown with "Apply again".
- **An override beats every rule.** A category set by hand on one transaction stays, whatever happens to the rules later.
- **Uncategorised is a first-class category**, shown prominently, but it is not in the list of categories. It is what a transaction has when nothing sets one, and it is the to-do list.
- **A transfer between own accounts is built in.** The app recognises it from the configuration, and it has no category at all ([Between own accounts](#between-own-accounts)). Nothing else is built in.
- **Every assignment can be explained.** Categorising returns, with the category, why: by hand (who, and when), by which rule, or nothing matched. For a transaction between own accounts it returns only that, with no category and no why. The screens show it.

### Owner sets

- **An owner set is the `owners` list of an account, as a set.** Its key is the person keys sorted and joined by `+`: `mila`, `mila+tom`. Person keys match `^[a-z][a-z0-9-]*$`, so a set key is safe as a file name.
- **Every account belongs to exactly one owner set**, and so to exactly one ruleset and one list of overrides. With two people that makes three sets, worked out from `owners` in the configuration, with no setting of their own.
- **A person reads and writes the documents of the sets they are a member of**, and no others. A set they are not in does not exist for them, as an account outside their lens does not: `404`. A private set is seen only by its owner.
- **The categories are one list for the household**, so the totals add up per category whoever's rule set them. Either person may change it.
- **When the configuration moves an account to another set**, its transactions follow the new set's rules from the next request. Rules and overrides in the old set that name it are kept and do nothing: a rule's `accounts` entry for an account outside its set never matches, and an override for a transaction outside its set is never applied. They work again if the account returns. The same holds when a person is added to or removed from an account, which changes its set's key: the old set's files stay, untouched.

### Between own accounts

Decided on 2026-12-09, and built in a slice of its own ([its spec](specs/2026-12-14-between-own-accounts.md)), ahead of the rest of 5d, since every total in 5d is built on it. The rule behind it is [principle 19](ux-principles.md): a cost is counted once, where it leaves the household. Moving money into savings, or back out to pay for something, is not a cost, and a purchase paid from savings is counted at the shop, not again on the transfer that paid for it.

- **A transfer between two accounts of one owner set is between own accounts.** It is recognised from the configuration, not by a rule: the transaction's counterparty account, ignoring spaces and case, is the IBAN of another configured account of the same set, closed or not, fetched or not. Both accounts belong to the same people, so the money stays theirs: it is never spending or income, in any view.
- **It has no category, and nothing can give it one.** Categorising answers it first, before overrides and rules, so no rule sees it, a takes-over rule cannot take it, and it never reaches the inbox or its count. The preview and the suggestion leave it out: a transaction between own accounts before or after a change is not a move, and it is not counted towards a suggestion. The screens never offer to set a category on it by hand: its sheet has no category to choose and nothing to clear, and the selection bar leaves it out of a category set by hand (below). The server does not refuse an override on one, since it never reads the transactions when it saves an override, but an override stored on one does nothing.
- **It is still shown, as Own accounts.** Where a category would be, the table's cell, the category filter's chip and a group's header read **Own accounts**, in the quiet weight, without the uncategorised dot. The category filter offers it after Uncategorised; the filter on how a category was set, and a stored rule's filter, never match one; the built-in rule's filter matches only them (Transactions, under Screens). Its sheet gives Own accounts as its category, in the normal ink, and in place of why it has it: "Between two accounts with the same owners, so it is neither spending nor income, and has no category." The selection bar says how many it left as they were: "1 between own accounts is left as it is." or "n between own accounts are left as they are."; when every selected transaction is between own accounts, it offers no category to choose.
- **The Rules screen shows it as a rule, and says what it means for the others.** Between us leads with a built-in rule, **Between own accounts**, which is not stored and cannot be edited or deleted; it reads as a rule does, and takes the lens's transfers between own accounts ([its spec](specs/2026-12-15-built-in-rule.md); Rules, under Screens). A rule that takes none because everything it matches is between own accounts is not shown as shadowed: its row, and its panel or sheet, say "Takes none: everything it matches is between own accounts.", where the line for a shadowed rule would be, with the signal, and the panel or sheet offers "Delete this rule" under it, so the rule can go. The editor does not offer the lens's own accounts to a rule. Shadowing leaves such transfers out in general: a rule that takes none because an earlier rule takes everything else it matches is shadowed by that rule, whatever it also matches between own accounts. Overlaps leave them out too: two Common rules that share only transfers between own accounts do not overlap, and an overlap's count and its transactions are of the rest.
- **A total of 5d that leaves it out says how much it left out** (principle 8). The categories screen's totals per category, which come before 5d, simply leave it out, since it has no category.
- **What the configuration cannot recognise stays a rule.** An account with no IBAN, such as a credit card, cannot be named by a counterparty account, so paying it off is categorised by a rule, into a category in `not-spending`; its own transactions are the spending.
- **Money between owner sets is not between own accounts.** A contribution to the shared accounts, a loan from the shared savings to one person and its repayment, and money between the two people are the household's own money at both ends, but each leaves one lens and arrives in another. They keep a category, in the group `between-us` (below).
- **It needs no more than the browser already has.** A person receives the IBANs of every account in each set they are a member of, which is every account a transfer between own accounts can name. The number of another person's private account reaches them in `otherAccounts` only when it already reached them on a transaction or in a rule, and then for naming only: an account of another owner set is never between own accounts.
- **Savings accounts are marked in the configuration**, decided for 5d and not built: `"savings": true` on the account, so a lens can show what it moved to savings ([user-stories.md](user-stories.md), D11): per period, the transfers between own accounts into a savings account, less those out of one. Each transfer is counted once, from the side of the account that is not the savings account, since a savings account the API cannot reach may have no side of its own in the archive. Interest is income, not money moved. The field is documented in [sync.md](sync.md) once it is built.

### The categories

```json
{
  "version": 12,
  "categories": [
    {
      "id": "c-7f3k2q9m",
      "name": "Groceries",
      "description": "Supermarket, market, bakery. Not toiletries.",
      "group": "day-to-day"
    },
    {
      "id": "c-9d1m4x2k",
      "name": "Food",
      "description": "",
      "group": "day-to-day",
      "merged_into": "c-7f3k2q9m"
    }
  ]
}
```

- **A category has an `id`**, `c-` and 8 to 16 lower-case letters and digits. Rules and overrides refer to a category by it, never by name, so a rename changes nothing anywhere else.
- **`group`** is one of `fixed-costs`, `day-to-day`, `irregular`, `between-us`, `not-spending` and `income`, in that order. `between-us` is built. The list is fixed in code. The year plan and the monthly set-aside amount are built on the groups.
- **What the groups count**, decided on 2026-12-09 for 5d. Spending is `fixed-costs`, `day-to-day` and `irregular`, and income is `income`. `not-spending` is neither, and is left out of both. `between-us` is money between the household's own lenses: a contribution, a loan between the shared accounts and one person and its repayment, money between the two people. In a lens it is a line of its own, in and out, apart from spending and income, so what a lens kept is its income and what came in from the other lenses, less its spending and what went out to them. Across the household the lines cancel out. Counted as the shared lens's income, a contribution would count the same pay twice in the household; counted as neither, it would look kept in the lens it left.
- **A name is required**, and unique among the categories in use (neither deleted nor merged), ignoring case and surrounding spaces. A description may be empty.
- **Any category can be renamed, regrouped, deleted or merged, and a deletion or a merge can be undone.** None is ever removed from the document: a save that drops an id is refused, and "deleted" is a mark.
- **Deleting and merging mark the category; they never rewrite what refers to it.** A person's private rules and overrides may refer to any category, and only their owner may see or write them.
  - **Deleting A** sets `deleted: true`. A rule whose category is A stops matching, so its transactions fall through to the rules below, or to uncategorised. An override to A stops applying, so its transaction goes back to the rules. **Restoring A** clears the mark and everything that referred to it works again.
  - **Merging A into B** sets A's `merged_into` to B. Wherever A is referred to, B is meant. **Undoing the merge** clears it.
- **`merged_into` always names a category in use, and a category is deleted or merged, never both**: a document with both on one category is refused. Merging A into B also points whatever was merged into A at B, in the same save, so no chain or cycle can form. Deleting B deletes whatever was merged into it, in the same save, and restoring B later does not bring back those merges: each of the others stays deleted, to be restored on its own, as a category of its own. Restoring a category whose name has since been taken is refused until one of the two is renamed.
- **A deleted or merged category is gone from every list and picker**, except a folded section at the bottom of the categories screen, where it can be restored.

### A rule

```json
{
  "id": "r-2b8w1c4d",
  "name": "Summer 2025",
  "category": "c-4h6t0p8s",
  "match": {
    "date_from": "2025-07-12",
    "date_to": "2025-07-20",
    "takes_from": ["c-7f3k2q9m", "c-1e5r8y3w", "uncategorised"]
  }
}
```

A ruleset is `{"version": 41, "rules": [...]}`, in order, at most 2,000 rules. A rule's `id` is `r-` and 8 to 16 lower-case letters and digits; its `category` is a category's id; its `name` is optional, up to 100 characters, and is what a trip is called (a rule limited to the trip's dates is the trip). All conditions in `match` must hold. An empty `match` matches everything, which makes a useful last rule.

| Condition               | Matches when                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `accounts`              | the account key is in the list. Only accounts of the rule's own owner set may be named.                       |
| `direction`             | `"in"` or `"out"`, by the sign of the amount                                                                  |
| `counterparty_contains` | any phrase in the list appears, as whole words, in the counterparty name after cleaning up (below)            |
| `description_contains`  | the same, in the description                                                                                  |
| `counterparty_name`     | the regular expression matches the counterparty name as it is, ignoring case                                  |
| `counterparty_accounts` | the counterparty account is in the list, exactly                                                              |
| `description`           | the regular expression matches the description as it is, ignoring case                                        |
| `amount_min`            | the absolute amount is at least this, in the smallest unit                                                    |
| `amount_max`            | the absolute amount is at most this                                                                           |
| `date_from`, `date_to`  | the booking date is in the range, inclusive                                                                   |
| `takes_from`            | the rules after this one, in the same ruleset, would give the transaction one of these categories (see below) |

- **The `_contains` conditions are what the editor's plain fields write**, and what the inbox writes. The regular expressions are for whoever switches a field to one. A pattern is at most 500 characters.
- **`counterparty_accounts` holds account numbers, never keys.** The editor offers every household account the browser knows as a tick, by its key under its owners: the person's own, and those of the other person whose number already reaches them. A tick writes that account's number, compact. The field for other account numbers beside them takes anyone else's, separated by commas; a household account typed there, by its number or by its key in any case, becomes its tick when the field is left, and is written once, as a tick, rather than refused. Any other key typed there is kept as typed, so it matches nothing. The editor shows a household number by its key again, as do the rule's words, under its owners ("Mila's bnka-mila", "our bnka-joint"), while a number of anyone else's is shown as stored. A rule's numbers are what it matches, so a ruleset two people share takes the same transactions for both, whichever accounts each of them owns. Numbers left as they were stay exactly as stored. The match is exact, so a bank that writes an account number with spaces is not matched by the compact one; the preview shows what a rule takes before it is saved.
- **`takes_from` is a list of category ids and `"uncategorised"`.** The rule holds only if the rules below it would give the transaction one of them, merges followed. This is what makes a holiday rule take the groceries, eating out, fuel and uncategorised of those days, and leave the salary and the mortgage where they were. An entry that resolves to nothing never holds. Since it depends on the rules below, a change below can change what it takes: a rule added at the end can take a transaction the takes-over rule held through `"uncategorised"`, so the inbox's "Always" shows such moves before saving.
- **An unknown condition is refused**, and so is a phrase that cleans up to nothing, a date that is not a date, `date_from` after `date_to`, `amount_min` above `amount_max`, and a pattern that does not compile.

### Cleaning up text

One pure function, used by the `_contains` conditions, the counterparty key and the suggestion alike, so the counts the inbox shows and the rules it writes always agree. It normalises to NFKC, makes the text lower case, removes digits, makes every run of anything that is not a letter (in any script) or a combining mark into one space, and trims. "Shop 1411 Utrecht" and "SHOP-8563, Utrecht" both become `shop utrecht`.

A phrase matches when its cleaned-up form appears in the cleaned-up text with a word boundary on both sides: `shop` matches `coffee shop central`, and `hop` does not.

The **counterparty key** is the cleaned-up counterparty name, so branches of one shop share a key. A transaction with no counterparty name, or one that cleans up to nothing, has none. A source that gives card payments no counterparty can have the view read the shop's name from the description instead (`counterparty_from_description`, [archive-format.md](archive-format.md)); categorising sees that name like any other.

### Overrides

```json
{
  "version": 7,
  "overrides": [
    {
      "transaction": { "account": "bnka-joint", "source": "api", "id": "20250714-00001234" },
      "category": "c-4h6t0p8s",
      "by": "mila",
      "at": "2026-12-02T20:14:05Z"
    }
  ]
}
```

- **A list**, not an object keyed by identity, so no identity can ever be read as a property name.
- **At most one per transaction.** Setting one replaces it. Clearing one removes it, and the transaction goes back to its rules.
- **`by` and `at` are set by the server**, from the session and its clock, and say who set it and when. `by` is a person key and never reaches a log.
- **A transaction may be overridden only in the set of its own account.**
- **An override is saved as a change**, not as a whole document: `{"version": 7, "set": [{"transaction": …, "category": …}], "clear": [{…}]}`, an empty change refused. A change touches only the transactions it names.

### One-offs

```json
{
  "version": 3,
  "one_offs": [
    {
      "transaction": { "account": "bnka-joint", "source": "api", "id": "20250714-00001234" },
      "note": "New washing machine",
      "by": "mila",
      "at": "2026-12-15T20:14:05Z"
    }
  ]
}
```

- **A list**, as overrides are, at most one entry per transaction.
- **`note` is optional**: absent, or text of 1 to 200 characters on one line, not blank.
- **`by` and `at` are set by the server**, from the session and its clock, as an override's are.
- **A one-off is saved as a change**: `{"version": 3, "set": [{"transaction": …, "note": …}], "clear": [{…}]}`. Setting one that is marked replaces it, clearing removes it, an empty change refused.
- **A mark does not change a category**, and categorising does not read it.
- **A mark that no longer fits is kept and does nothing**: its account left the set, or the transaction is now between own accounts. It works again if the configuration changes back.

### Validation

Checks in `shared`, split in two so that an ordinary change to the configuration can never lock anyone out of their own rules:

- **The shape of a document** is checked every time a file is read and every time a save arrives: keys, types, ids, groups, names, conditions, patterns that compile, dates that are dates. Anything not explicitly allowed is refused, and a problem names a position, never a value.
- **The configuration** is checked only for what a save adds or changes: a rule whose id is new or whose content differs from the stored version must name only accounts of its set, an override a save sets must name a transaction of its set, and so must a one-off a save sets. Clearing an override or a one-off is not checked against the configuration. What was valid when it was saved stays saved, and stays inert while it no longer fits.
- **Against the categories**, on every save: each rule's `category` and `takes_from`, and each override's category, must be an id in the document, deleted and merged ones included. One-offs are not checked against the categories. A save of the categories may never lose an id.
- **The server never runs a rule.** It only checks that each pattern compiles. Running a person's patterns on the server brings a pattern's cost with it, which 5d has to bound before the server categorises for a reader.

### Computing categories

Categorising is a pure function of the rules, the overrides, the categories and the normalised view, in `shared/src/categories/`. In 5c it runs in the browser: the server sends a person their transactions with their documents, and the browser categorises them once at load and again after every change. So a rule change takes effect on save, and the nightly sync needs no hook into the app. Nothing is cached on disk. In 5d the server categorises too, for the accounts a reader may see but whose rules they may not.

The same package holds the **preview**: given a set's transactions and their categorisation before and after a change, the transactions whose category would change, grouped by from and to, largest first. A rule edit, a new rule, a move, a deletion and a merge are all previewed this way before they are saved. And the **suggestion** for the inbox: among the other transactions of the set with the same counterparty key that have a category, the one most of them have, how many, and whether most were set by hand or by rule, ties going to the most recent.

## Screens

What the screens show, and why, is decided in [user-stories.md](user-stories.md) and [ux-principles.md](ux-principles.md). What they look like, and how their words are written, is in [visual-design.md](visual-design.md).

There are six, at `/inbox`, `/transactions`, `/rules`, `/categories`, `/totals` and `/settings`. The first five are reached from the menu under the top bar, and Settings from the person's own part of the bar, beside the theme and logout. Any other path is the inbox. Inbox, Transactions, Rules and Totals show the lens; Categories is the household's and does not, and Settings is the person's own.

- **Inbox.** The uncategorised transactions of the lens, one at a time, newest first. A transfer between own accounts is never one of them, nor in the count, nor taken by an "Always" ([Between own accounts](#between-own-accounts)). Three buttons under the count change what comes first, for catching up on a long history: **Newest**, **Largest**, by the size of the amount whether in or out, and **Most from one counterparty**, the counterparty key with the most waiting first, each counterparty newest first, ties to the one with the newer transaction, and a transaction without a key a counterparty of its own; in that order the card says how many from its counterparty wait, skipped ones left out, so one "Always" can take as many as possible. The order chosen is kept as the transactions' view is, in the page's memory. A card shows the date, account, counterparty, amount and description, the suggestion with how it was set, and then a select of every category in use, grouped as everywhere else, that starts at the suggestion when there is one, so taking the suggestion is one tap. Choosing one asks how far it reaches. **Always** adds a rule at the end of Common, which is the end of the stored list, with the counterparty key as its one phrase and no direction, so refunds follow; the card shows how many uncategorised transactions the phrase would take, and the phrase can be edited first. A rule at the end takes only what nothing earlier took, with one exception: a takes-over rule above it that lists uncategorised holds only while the rules below it leave a transaction uncategorised, so a rule at the end can move what the takes-over rule held through Uncategorised, out of the takes-over rule's category and into its own. So "Always" works out what it would move first: when every move starts from Uncategorised it saves at once, and otherwise it shows the moves, with Save and Cancel, before anything is saved. On a list stored in an older order, which the save also puts in order, the line above the moves says that instead of how a takes-over rule leads to them (see Rules are an ordered list). **Just this one** is an override. A transaction with no key is offered only the second. The suggestion says "most set by hand" of several only when more than half were, and otherwise does not say how. Skipping is not stored: a skipped transaction leaves the queue for this visit, and comes back when the screen or the lens changes or the page is loaded again. The top says how many are left, counting every uncategorised transaction, skipped ones included, so it is always the number the menu shows; when the queue is empty but skipped ones still wait, the line under it says how many, and that they come back.
- **Transactions.** The table over the lens, opened on one account: the lens's default in the person's preferences, or every account when there is none. A bank's view is quick to read because it shows one account, and most visits look at one. After that the screen comes back as it was left, for each lens: the search, the filters, the amounts as typed, the sort and the grouping, so a search worked out here is still here after writing its rule under Rules. It is held in the page's memory, never on the device, so a reload, or the new page a release or a day-old page loads on the next change of screen, opens afresh again; so does a new default account for the lens in Settings. The selection, the filter panel and any open sheet are not kept. Each row reads from the household's side: the date, the account, an arrow, the counterparty, the amount, the description and the category, or Own accounts for a transfer between own accounts. A one-off reads "one-off" after the category and its "by hand" or "by rule", in muted ink like them and never a colour. The arrow points away from the account for money out and towards it for money in, in the money-in colour when the amount is; a counterparty account that is any of the household's accounts, the other person's private ones included, is named by its key, in the account's weight, where anyone else's name stands out. On a phone the first line is the account, the arrow, the counterparty and the amount, and the second the date and the category. Above the table only the search and one button, "Filter and sort", which folds away: the accounts, a list of ticks with Any account first, then the sort, the grouping and the other filters. Search in the counterparty, as the table names it, so any of the household's accounts is found by its key, and the description: with one account shown, another's key finds the transfers between the two. Filters on accounts, category (Uncategorised and Own accounts included), how it was set, one-offs (Any, Only one-offs or Leave out one-offs, with the chip "One-offs only" or "One-offs left out"; a transfer between own accounts is never a one-off, so Only one-offs never shows one), money in or out, dates and amount, each shown as a chip and cleared in one tap, except the accounts the screen opened on, which have no chip; clearing the accounts' chip goes back to them, and a chip of "Any account" says every account is shown. A rule filter, which no panel offers and a link brings: Rules' "Show all n in Transactions" and `/transactions?rule=<rule id>` open the screen on that rule's transactions alone, every account of the lens and no other filter, so the count is the one the panel gave, under a chip "Rule: <its title>". Arriving replaces the view kept before. The chip is cleared in one tap, which puts `/transactions` in the same history entry, so Back still returns to the rule and never steps through filters; the address holds the rule id and nothing typed. The remembered view keeps the rule, and drops it quietly once the lens no longer has the rule. A rule of another of the person's lenses shows that lens first; a rule in none is dropped, the view kept as it was. The built-in rule's id is `own-accounts`: `/transactions?rule=own-accounts` shows the lens's transfers between own accounts, under the chip "Rule: Between own accounts". Every lens has it, so the remembered view keeps it in each lens, and arriving with it keeps the lens shown. Sort by date, amount or counterparty; group by month, year, category, counterparty or account, the last only when more than one account is shown, each group's header with its count and total over the whole result. Rows are selected one at a time, a range at a time, or as "all that match". A tick with shift held reaches back to the row ticked last: every row shown between them takes the state the ticked row goes to, and rows outside the range keep theirs, so several ranges can be built up in turn. The bar offers a category by hand (overrides), which leaves out the transfers between own accounts and says how many it left, and is not offered when every selected row is one, "Remove the hand-set categories" (clears them, so the rules apply again), "Mark as one-off (n)", which marks without a note every selected row that is not between own accounts and not marked yet, leaving the marks already there and their notes as they are, and "Not one-offs (n)", which clears the marks of those that have one, each resting when its n is 0, and, when dates are filtered, a dated rule: a name, a category and the categories it takes over, with the day-to-day group and uncategorised ticked, placed first in Date ranges, which is the top of the stored list. Tapping a row opens it: first where the money went, read top to bottom, From, the amount, To, so the direction never has to be worked out from the sign; then every field and why it has its category, naming the rule by its title as the Rules screen does ("By Groceries: counterparty contains …", or for one set by hand "Without it: Groceries, by Groceries"), never by its place in the stored list, a category to set by hand, and, when one was, "Remove the hand-set category": its rules decide again, and it is uncategorised when none matches. Between why and the category to set by hand comes **One-off**: unmarked, "Mark as one-off", which opens a field, "Note (optional)", of up to 200 characters, with Mark and Cancel; Enter marks, and Escape closes the field, not the sheet. Marked, "One-off", its note on the line under it, and "Marked by Mila on 15 Dec 2026" in muted ink (the day is the mark's UTC day), then "Change the note", the same field filled in with Save and Cancel, and "Not a one-off", which clears the mark at once. A mark is saved as an override is: built on the version it was sent with, applied again on top of the other person's save except for the transactions they changed in between, which keep theirs and are named in the overrides' words, and while it is on its way the one-off buttons of the sheet and of the bar rest. A transfer between own accounts says why it has no category instead, and offers nothing to set, remove or mark. The household's side is the account's key with its owners; the other side is the counterparty's name with its account number, an IBAN in groups of four, or "No account number", unless that number is one of the household's accounts, the other person's included, which is then named by its key with its owners. A positive amount is money in, as the table colours it. The fields under it leave out the amount, the account and the counterparty, which it already shows. The table draws 50 rows at a time and more as the end nears: each row costs its layout, its paint and, where an app on the device has turned on the browser's accessibility tree, its place in that tree, so 200 at a time held the page for a fifth of a second on a laptop. Rows are never skipped by `content-visibility`, which would take the rows below the screen out of that tree. Rows are only added, never recycled, so they stay plain HTML. Totals and selections cover the whole result.
- **Rules.** The lens's rules in three tabs, in the order they are checked: Between us › Common › Date ranges, each key with how many rules it holds, and under them one line saying where the open tab's rules come in that order; Between us's also says what it is for, and that what is built in is checked before its rules: "Money between our lenses: contributions, loans, and between the two of us. Checked first: what is built in, then these, in this order." A list stored in an older order has one more line above the tabs, with "Put in order" (see Rules are an ordered list). `/rules` opens on Common; the address names the tab and the rule chosen (see the router below). **Between us** is numbered, in the order the household keeps: each rule its name over its words, its category, and how many transactions it takes. It leads with the built-in rule, **Between own accounts**, which is not stored: first and unnumbered, the tag **Built in** before its title, its words "counterparty account is another account with the same owners", its category **Own accounts** in the quiet weight, and how many of the lens's transfers between own accounts it takes. It is left out of the tab's number, which stays the number of rules the household keeps, and it shows when the tab holds no rule, in place of the line saying there are none. On a phone its row reads the tag, the title and what it takes, over Own accounts and its words. **Common** has a search, over a rule's name, its words and its category's name, in any case, and a sort: by category (the default, then by the rule's name), by counterparty (its first phrase or pattern, read without the anchors it starts with, and rules with none last) or by how many it takes, most first. Its columns are the category, when (the rule's words) and takes. **Date ranges** are newest first, by their from date or else their to date: the name over the dates and any other condition in words, the category and takes. A rule's title is its name, or its category's when it has none. **On a laptop**, when the screen is at least 52em wide, the width at which Transactions turns its rows into a table, the chosen rule is read in a panel beside the list, its row ringed, and the tab's first rule is read when none is chosen; the panel stays in view while a long list scrolls. A chosen Common rule stays in the panel when the search hides its row, and choosing the tab that is already open reads its first rule again. **On a phone** each list is two-line rows, the title and what it takes over the category and the words, and a tap opens the same content in a sheet. The panel and the sheet read, from the top: the tab, and in Between us where the rule is checked ("checked second of three"); the title; Edit; the conditions, a label and a value each, in the editor's order, household accounts by key under their owners; the category; "Takes n · n set by hand instead"; then any overlap, or the line for a rule that takes none because an earlier rule catches all it matches, naming that rule, or the line for one that takes none because everything it matches is between own accounts, "Takes none: everything it matches is between own accounts.", over "Delete this rule", which leads to the deletion's preview as Edit's does; and the latest it takes, its four newest transactions, a household account named by its key, and, when it takes any, "Show all n in Transactions". That takes-none line is in the rule's row too, with the signal, in every tab: on a laptop under its words, in Common inside the When column, and on a phone under the second line. **The built-in rule** reads, from the top: "Between us · built in, checked before every rule"; its title; "Built in. It follows the accounts and their owners in the configuration, so it has no Edit and cannot be deleted."; its conditions, "Counterparty account: Another account with the same owners" and "These accounts", the lens's own accounts under their owners as a rule's counterparty accounts are shown, a row left out when none of them has a number; "Category: None: neither spending nor income"; "Takes n transactions · before any rule sees them"; the latest it takes; and, when it takes any, "Show all n in Transactions". It has no Edit, and its address is `/rules/between-us/own-accounts`, which no stored rule can have, since a rule's id starts `r-`. An address naming it under another tab opens Between us with it read, in the lens shown. On a laptop Between us reads it when no rule is chosen, as the tab's first. **Overlaps**: two Common rules overlap when a transaction of the lens, one set by hand included, matches both; a transfer between own accounts is left out, since no rule sees it. They are flagged with the signal: the menu's "Rules" carries the number of overlapping pairs, the Common key a dot, each of the two rows a line "Also matched by <other>: n", and the panel says which of the two comes first and keeps them, with "Show the n", the shared transactions listed in the panel, and "Open <other>", which reads that rule instead. In these words an unnamed rule, as every "Always" rule is, is named by its category and its first phrase, "Groceries (albert heijn)", so two of one category read apart; everywhere else its title is its category's. In Common the overlap says why a rule takes none; the takes-none line stays in Between us and Date ranges, and for a Common rule that a rule of another tab catches. The view by category, ▲ and ▼, and the preview of a move under a rule are gone: Common, sorted by category, reads as the view by category did. **Editing** is done where the rule is read: Edit turns the panel or the sheet into the editor, the same rows in the same places, with Cancel and Save where Edit was, and the line above the title saying the tab and "editing", or the tab the fields now move the rule to ("Moves to Common"). The fields are the name, always; then each condition the rule has, a field each, in the order the rule reads; the category; Checked, in Between us; and last "Add a condition", offering the rest, and the categories it takes over only once the rule is dated. Phrases are a text area that grows as they are typed, with its Regular expression tick. The counterparty account is ticks, the household's accounts under their owners, then a field for anyone else's numbers. The lens's own accounts are greyed and cannot be ticked, with "Money between these is built in, as Own accounts." under them, since money between them is the built-in rule's; another lens's accounts are not greyed. One the rule already names stays ticked and can be unticked, but once unticked it cannot be ticked again, so a save changes nothing the household did not touch. One of the lens's own accounts typed among the others, that the rule did not already name, is not ticked and stays in the field as typed, and the field says, as soon as it is left, "Money between this lens's own accounts is built in, as Own accounts: a rule cannot name them."; the rule cannot be saved with it. Choosing Counterparty account under "Add a condition" puts focus on its first tick that is not greyed. In Between us, Checked is a select, "First of three" to "Third of three", a new rule last unless another place is chosen, and the place is sent only when it was changed. "What changes" is the preview: every edit, new rule and deletion shows its moves before it is saved, and an edit that would make a Common rule share transactions with another says how many, which of the two comes first and keeps them, and that both will show as needing a hand, without refusing the save. "Delete this rule" comes last, and leads to the deletion's preview. Each field says its problem once Save has been tried, and focus goes to the first, except the others field's own-account problem, said once the field is left; the other person's newer version is shown with "Apply again"; a rule the fields cannot hold is shown in words, and can still be deleted. While a rule is edited the tabs, the list, the built-in rule's row with it, and "Add a rule" rest, dimmed and out of reach; the menu stays usable, and leaving the screen drops the edit. Escape and Back cancel it, and never save. "Add a rule" opens the editor for a rule shaped for the open tab, its header saying which tab it goes in and following the fields as they change: shaped for Date ranges it reads "Goes in Common until it has a date" until a date is entered, then "Goes in Date ranges", and shaped for Between us "Goes in Common until a household account is ticked"; once it is saved, the screen opens that tab with the new rule chosen. A new Date range goes first of all, a new Between us rule at the end of Between us unless Checked places it, and any other new rule last. An edit that changes which of the three a rule is moves it to where a new one of that kind would go, and the screen follows it to its tab. A rule the other person deletes while it is read is said to be gone: on a laptop the tab's first rule is read under the line "<title> is no longer there: the other person deleted it.", and on a phone the sheet says so in place of the rule, until it is closed. An edit open on it says so too, and can only be cancelled. A rule the other person moves to another tab while it is read stays read where it is, its own tab above its title; the screen follows only its own saves. The line saying how many transactions are uncategorised stays at the end. Arriving at a rule's address opens its own tab with the rule chosen: in the panel, its title taking focus and its row scrolled into view, or in its sheet. A rule of another of the person's lenses shows that lens; a rule in none opens the tab the address names, or Common, with nothing named and focus on the screen's title.
- **Settings.** What the person chooses for themselves, in their preferences: for each of their lenses, named as the lens switch names it, the account the transactions screen opens on, or Any account. A select saves as soon as it changes. A save that another device of theirs beat is not made, and the screen shows what that device saved.
- **Categories.** The list by group, each with its description and this calendar year's total over what the person sees, to which a transfer between own accounts adds nothing. Add, edit, delete and merge, the last two after a preview of what happens to the person's own transactions. The other person's private transactions cannot be counted, and the confirmation says they may be affected. Deleted and merged categories are folded away at the bottom, to restore.
- **Totals.** What each category of the lens came to, per calendar month; payday periods come with daily use (5f), and the code takes the period as one function (`client/src/totals/months.ts`) so they can replace it. The rows, in order: Income and its categories; Fixed costs, Day to day and Irregular, each with its categories; **Spending**, the three, under a rule; **Between us**, a heading with two lines, **In from our other lenses** and **Out to our other lenses**, the money in and the money out of every `between-us` transaction, each shown positive; **Uncategorised**, muted; and **Kept** in the table's foot, income and in from, less spending and out to. A spending amount is money out less money in, so a refund lowers the category it lands in, and an income amount the other way round; either is shown with `−` when negative. Not spending and transfers between own accounts are in no row and no total. Uncategorised is in neither Spending nor Kept, and a line under the table says so whenever a month read has one; a transaction in another currency is in no total, and a line under the table counts them. A category has a row when the lens has a transaction of it in the months the view reads, and a group with none is left out, except that Spending, the Between us lines and Kept always show. A category's name with a description is dotted under, and shows the description in a note under the name: while a mouse rests on it, after 300 ms, so passing over the names shows nothing, and kept by a click, a tap or a key until the name is chosen again, or a press elsewhere, Escape, focus moving on, a scroll or a resize closes it. One note shows at a time. A screen reader hears the description with the name (`aria-description`), and not again from the note. A line under the table says so whenever a category shown has one: "Point at or choose a dotted name to read its category's description.", or on a phone "Tap a dotted name to read its category's description." An amount of zero, or a month with nothing, is `–`. On a laptop the screen shows **twelve months**: the last twelve complete months, oldest on the left, each header its short name with the year under January and under the first, then **Total** and **Per month** after a rule, whole euros, rounded per cell. Per month divides by the months shown that the lens has history for, from its earliest transaction; months before it are `–` and not counted. While the span ends with the month before the current one, the current month comes last, apart, tinted, "Dec so far", in neither. ‹ Earlier and Later › step a year: Earlier until the span holds the lens's earliest month, Later never past the last complete month. One line above the table says what was kept: "Kept €1,431 over these 12 months, €119 a month.", or "€1,569 more went out than came in over these 12 months, €131 a month."; a span with one month of history names it, "Kept €40 in November 2026.". A month's header, from the lens's earliest month on, is a key that opens **one month**, named by its own words and ", on its own"; a month before the lens's history is plain text, as its `–` cells are. One month is all a phone shows, below 52em as Rules switches: the same rows, the month and its Per month both in cents, Per month in muted ink, money in keeping its colour; Per month is the average of the last twelve complete months whichever month is shown, so the two views never disagree, and the muted line under the heading says so: "Calendar months, in euros. Per month is the average of Dec 2025 to Nov 2026." ‹ and ›, 44 px keys named for the month each goes to, step a month, back to the lens's earliest and on to the current month, "December 2026, so far". Its line names the month, in whole euros: "Kept €355 in November.", "Kept €1,040 so far in December.". The line under its table is "Tap an amount to see its transactions." on a phone and "Every amount opens its transactions in Transactions." on a laptop. A phone opens on the last complete month, or on the current one for a lens whose history starts there, and keeps a month only once ‹ or › is pressed; a screen that then widens shows that month, with Twelve months. A laptop's **Twelve months** returns to the span it came from. A header's key puts focus on the month's heading, and Twelve months puts it back on that month's header. **Every amount but Kept opens its transactions**: Transactions on every account of the lens, the line's categories (a group's or Spending's that have rows, Between us's with the direction, Uncategorised as itself), and the dates of its month, of the months counted for Total and Per month, or from the first of the current month to today, and no other filter, except Leave out one-offs while the switch is on. Totals writes that view into the page's memory as the one Transactions keeps for the lens, in place of whatever was kept, as arriving from a rule does, so no date or category reaches the address. Kept opens nothing: no filter selects exactly what it counts. The amounts are buttons, named for what they open ("Groceries, November 2026: €654. Show its transactions."), not links, since a new tab could not carry the view. **Leave out one-offs** is a checkbox above the table, in both views, shown only when the lens has a marked row and off whenever Totals opens afresh. On, every number leaves every one-off out: a category whose only rows are one-offs has no line, and Per month is still Total over the months counted. Under the table, with the other notes, a line counts the one-offs among the rows the table counts, in the months it reads: "These months hold 3 one-offs." with the switch off, "Leaving out 3 one-offs." with it on, and nothing when there are none; a one-off in another currency, in Not spending or between own accounts, or outside the months read is not counted. A cell opened with the switch on carries Leave out one-offs, so its transactions add up to the amount. The switch is kept with the span and the month in the page's memory per lens, so Back from Transactions returns to Totals as it was left; a reload opens afresh. It is all computed in the browser from the store, so a category or rule saved elsewhere shows at once.
- **Every select of categories reads as that list does**: one option group per group, in the same order, each by name (`CategoryOptions`). So does every list of categories to tick, what a dated rule takes over: Uncategorised first, then each group under its name (`TakesTicks`). A category a rule still takes over but that is no longer in use comes last.

When two people save at once:

- **A save names its version.** When the other person saved first, the save is refused and the client has their document.
- **An override change is applied again** on top of it, except for transactions the other person changed in between, which keep theirs and are reported.
- **A rule or category change is not applied again silently.** The screen says the other person saved meanwhile and shows the newer version.
- **A selection too large for one save** (512 KiB) is refused with a message before it is sent.
- **Amounts, counts and dates are formatted in one place**, `client/src/format.ts`, in the British form and with the transaction's currency ([visual-design.md](visual-design.md)). An amount is typed either way, `12.50` or `12,50`, and shown back in the British form.

## The client

- **React 19, bundled by esbuild.** `react` and `react-dom` are its runtime dependencies, pinned exactly in `client/package.json`, and the only ones it may have until another is added on purpose ([architecture.md](architecture.md)). React was chosen over Preact because the screens are expected to want headless widgets, which need React proper. The four screens of 5c needed no more: the router, the table and the sheets are the client's own, on React and the platform. Libraries for charts are chosen with the screens that need them.
- **Bundled at build time into static files**, which the server serves from `CLIENT_DIR`. This is the only part of the project with a build step.
- **Confined by the Content Security Policy** the server sends: scripts, styles and requests from and to its own origin only, with no inline script and no inline style. No component uses the `style` prop or `dangerouslySetInnerHTML`.
- **Browser code imports no `node:` module, uses no `process` and logs nothing.** ESLint enforces all three in `client/src/`, tests excepted.
- **No linter checks the rules of hooks.** Review keeps them, with React's own warnings in development: `npm run dev` builds React in development mode, which warns in the browser's console.
- **Categorising runs here**, because `shared` does. That is what lets the rules editor preview a change without saving it, and the inbox count what a rule would take.
- **Filtering, sorting and grouping run in the browser.** The app must feel instant, and a round trip per filter does not. The server sends a person their transactions in one request, already cut to their lenses, and the browser filters, sorts and groups them. That is safe only because the server never sends anything outside them (see Lenses). The functions are pure and tested in Node: `client/src/transactions/query.ts` and its neighbours.
- **Everything is in memory.** `GET /api/data` is asked for once, after login, and a save sends one document and takes back what was stored. Store updates are updaters, applied to the store as it is when the save returns, not as it was when it began.
- **A page that stays open catches up by loading again** (`client/src/fresh.ts`, wired in `app/App.tsx`). A page can live for days, the Android app's above all, which has no reload, so it notices when it has fallen behind:
  - **A release** is a change in the assets `index.html` names. Every asset is named for its content and `index.html` is sent `no-cache`, so a new `index.html` names new files. All five are compared, not the script alone, so a change to the stylesheet alone counts; a push that changes no asset is no release. Only `<script>` and `<link>` elements are read, and the running page is read whole, as `index.html` is, since its main script is in `<body>`. The page asks for `/` with `cache: "no-store"` when it comes back into view and every 15 minutes while in view; an ask that fails learns nothing, and the next one asks again.
  - **Stale data** is data loaded before the most recent 06:00 on the device's clock, after the nightly sync, or loaded later than now by a clock since put back. Data that arrives during the day, such as an import, is seen the next day or after a reload by hand.
  - **Once either is true, the next change of screen loads its address as a new page**: the menu, a link to another screen, back or forward to another screen. Back that closes a sheet or the menu stays on the screen. Leaving a screen already drops what was open on it, so nothing typed is lost. While a save is on its way the change stays in the page, since a new page would cut the save off; the one after it loads.
  - **Coming back into view to stale data reloads at once**, unless the page holds something: a sheet or the menu open, focus in a text field, or a save on its way. Then it waits for the next change of screen. Text typed into a field that has since lost focus is not held. A release alone never reloads on coming back. A page the back-forward cache shows again is loaded again if it had fallen behind.
  - **The unavailable page asks too, and reloads on a release** (`client/src/shell/Unavailable.tsx`), when it is shown and when it comes back into view. Just after a deploy it may be the old page talking to a new server, whose answer the old page may not read, so trying again in the page would fail the same way every time. The page holds nothing a reload would lose. A server still down learns nothing, as above, and the page waits for the button.
  - In `npm run dev`, a rebuild of the client is a release.
- **Nothing but the theme and the lens reaches the device's storage.** No transaction, rule or category goes into `localStorage`, `sessionStorage`, IndexedDB or a cache, and there is no service worker, so a lost phone holds no bank data. What a screen keeps of itself for the next visit, such as the transactions' search and filters, is held in the page's memory (`client/src/remember.ts`) and goes with the page.
- **Each screen starts again when the lens changes**, so nothing typed or selected for one lens is carried into another.
- **Sheets are the native `<dialog>`**, opened as modal, so the page behind is inert. Focus moves to the sheet's heading, and back when it closes. Escape, the close button and a press on the backdrop each close it, through the screen. A press counts as the backdrop's only if it begins and ends there, so a text selection dragged out of the sheet leaves it open. A sheet with no close button, one whose Cancel ends it, a rule being edited or "Put in order", leaves a press on the backdrop alone, so a missed tap never throws an edit away; Escape and back still cancel it. Back closes a sheet too, the phone's back button included, and leaves the screen where it was: opening a sheet adds an entry to the browser's history at the same address, which back takes away. A sheet closed any other way takes its own entry away, so the next back leaves the screen as it would have, and the address it showed last is left on the entry under it, so a rule saved in it stays named. A change of screen with a sheet open replaces the sheet's entry rather than adding one after it (`ui/layers.ts`, with `ui/backCloses.ts` over the browser's history). The open menu, and a rule's edit beside the list, are such layers too, and so is an edit in a rule's sheet, on top of the sheet's: back cancels the edit, then closes the sheet. A layer closed and opened again at once, as React's development mode runs every effect twice, keeps its one entry.

### The shell

- **Four states:** loading, unavailable, signed out and signed in. Every page load starts at loading, which asks `GET /api/session`. A `401` is signed out, a session is signed in, and anything else is unavailable: a `503`, a network failure, or an answer of unexpected shape.
- **Unavailable never falls back to the login page**, because a login against a server that cannot serve would only fail. It says so in one line, with a button to try again. The shell's unavailable page and the app's, when the data cannot be loaded, are the same page, and it loads itself again if there has been a release (see A page that stays open).
- **The login page** has a username and a password, labelled, with `autocomplete="username"` and `autocomplete="current-password"`, so a password manager fills them. A wrong password and an unknown username show the same message. A `429` says when to try again, from `Retry-After`. Submitting is a `fetch` with a JSON body, not a form post.
- **After a login the shell asks for the session again**, since the cookie is the server's to read. If that finds no session, the browser did not keep the cookie, and the login page says so and asks for cookies to be allowed for the site.
- **The page behind the login** has a top bar, the calculator's body ([visual-design.md](visual-design.md)), holding, from left to right, the mark and the wordmark, the lens slot, the person's name, the theme control, Settings and logout, the controls as round keys. Below it, the menu of the five screens: links, each with its own address, the current one lit, behind a disclosure button on a narrow bar. Under them the current screen. On a laptop the bar and the menu are two rows. On a narrow bar, a phone's, the bar is one row: the mark, the lens switch, the one control used every day, and the menu's button. The person's name, the theme control, Settings and logout move into the menu, under the five screens and a rule. The open menu dims the rest of the page as a sheet's backdrop does, and closes on Escape, a press on what it dims, back, or a change of screen.
- **The menu's Inbox carries the count of what is left to categorise**, with a signal dot, when there is any: every uncategorised transaction of the lens, the same number the inbox shows. A screen reader hears it as "Inbox, 446 left".
- **The name is the session's `person`**, the configuration key, which is a first name. CSS capitalises it.
- **The lens slot** holds the lens switch, a native `<select>` like the theme control, labelled "Whose money" for screen readers; the label is not shown. With one lens the slot keeps its size and the switch is not drawn, so the bar does not move. The choice is kept under the `localStorage` key `money.lens`, and storage that fails falls back to the first lens.
- **Logout** posts `{}` with the session's CSRF token in `X-CSRF-Token`, and returns to the login page, as a `401` does. A logout that cannot reach the server leaves the person signed in, and the top bar shows the unavailable line.
- **The theme control is a native `<select>`**, labelled "Theme", with System, Light and Dark. It is accessible and works by touch, with no widget library.
- **Every page has an `<h1>`**: "Log in" on the login page, the unavailable line itself on the unavailable page, and on the page behind the login the screen's own heading. After a login, a logout, a retry or a move to another screen, the control that had focus is gone or has done its work, so focus moves to the new page's heading, which a screen reader then reads. The first page of a load is left alone, and so is the Rules screen reached with a rule in its address, which puts focus on the rule. A tab or a rule chosen moves no focus. `focusesHeading` in `client/src/shell/state.ts` decides it between the shell's pages, and `client/src/app/App.tsx` between screens, where `focusesItself` makes the Rules screen's exception.
- **A small router of the client's own, on the History API** (`client/src/router.ts`). The address names the place: the screen, and on Rules the tab and the rule. `/inbox`, `/transactions`, `/categories`, `/totals` and `/settings`; `/rules`, `/rules/between-us`, `/rules/common` and `/rules/date-ranges`, each tab with `/<rule id>` for the rule chosen or open; and `/transactions?rule=<rule id>`, Transactions filtered on a rule. The built-in rule's id is `own-accounts`, in both: `/rules/between-us/own-accounts` and `/transactions?rule=own-accounts`. The first part of the path is the screen, and anything unknown is the inbox; an unknown tab is `/rules`, and any other query parameter is passed over. The address is written back as the place writes it, so one with more in it reads as the place it names. `/rules#<rule id>`, which an older page made, is still read as that rule, and nothing makes it any more. The server already answers a path without an extension with `index.html`.
- **The address holds places and rule ids only.** Never a search, an amount, a date, an account or a category, nor anything typed.
- **History.** A move to another screen, by the menu or a link such as "Open the rule that set it", is a new entry. A sheet, an edit and the open menu are layers, which back closes (see Sheets). Everything else replaces the current entry in place, so back never steps through it: a tab, the rule chosen, and the address a screen settles on (`/rules` on a laptop names Common and its first rule; on a phone it stays `/rules`). On a phone a tap chooses the rule as a laptop's click does, and its sheet opens as a layer over that entry, at the rule's address; closing the sheet, by back or any other way, leaves the entry naming the tab alone, so back returns to the tab's own address. Only an entry naming the sheet's rule is changed: a jump further back, from the browser's history menu, to another screen or an older entry of Rules, leaves the entry it reaches as it was. Back from a screen reached from the sheet comes back to the rule's sheet, as a laptop comes back to its panel. A change of width with a rule named keeps it: a phone's open sheet becomes the laptop's panel at the same address; a laptop's chosen rule opens no sheet when the screen narrows, and the address names the tab alone. A change of lens drops the rule from the address, since each screen starts again; an address naming a rule of another of the person's lenses shows that lens. Back and forward read the place from the address. **An amount on Totals always moves in the page**: `navigate` takes `{ inPage: true }`, which skips loading the next screen in full after a release or on stale data (see A page that stays open), because a full load forgets the page's memory, and the memory carries the view Transactions is to open on; without it the cell would promise its transactions and open them unfiltered. Only Totals passes it, and the next move by the menu loads in full as before.
- **Every request** goes to the same origin with `credentials: "same-origin"`, through `client/src/api.ts`, which takes `fetch` as a parameter so Node can test it.
- **Every word the app shows is written once in `client/src/copy.ts`**, in Money's voice and in British English ([visual-design.md](visual-design.md)). `copy.test.ts` refuses an exclamation mark, an emoji and a few American spellings. The page's title is the name, Money, and its language `en-GB`.
- **A notice says whether it is a problem.** A save that failed, was refused, was too large or met a newer version shows the signal dot before its words; a save where the other person's choice stands (a conflict, a rule or category that no longer applies, a category already gone), and "that rule is already there", are information and show none. A category name that is taken still shows it.

### The frontend's principles

Each is built into the shell, so every screen inherits it.

- **Phone-first.** Designed at 360 px and widened from there. Breakpoints are in `em`, so a reader who enlarges text crosses them at the right point.
- **Text respects the reader.** `:root { font-size: 100% }`. The global grid (type, spacing, radii) is in `rem`, a component's internals in `em`, and nothing is in `px` but borders and the hit-area floor.
- **Tokens as custom properties**, in `client/src/styles/tokens.css`, in three layers: primitive (the scale), semantic (a job, never a colour, and the only layer that changes with the theme), and component (only where a component needs a knob). The semantic tokens are listed with their jobs in [visual-design.md](visual-design.md); `tokens.test.ts` checks their contrast in both themes, and that none is red or green.
- **Cascade layers**, declared once, first, in this order: `reset, tokens, base, layout, components, utilities`. Hand-written CSS Modules; no utility framework and no CSS-in-JS.
- **Components adapt to the width they are given**, through container queries, and fall back to one column where those are not supported.
- **A hit area is at least 24 px** (`--hit-min`), whatever the text size, measured on what takes the tap and not on the painted box. Keys and fields are 2 rem (`--key`), a table row on a laptop 1.875 rem (`--row`), and a list row on a phone two lines; the density is in [visual-design.md](visual-design.md).
- **Light and dark follow `prefers-color-scheme`**, with an override stored on the device under the `localStorage` key `money.theme`, as `light` or `dark`; system is the absence of the key. An override puts `data-theme` on `<html>`, which repoints the semantic layer. Reading and writing storage never throws: with storage blocked, the system setting wins.
- **No flash of the wrong theme, and no inline script.** `client/src/theme/boot.ts`, built as a small classic script, loads in `<head>` without `defer`, before the stylesheet, and sets `data-theme` before the first paint. It shares `theme.ts` with the app.
- **Reduced motion is respected**, and fails open: under `prefers-reduced-motion: reduce` transitions and animations stop.
- **Fail open, not broken.** Feature queries guard anything newer. A `<noscript>` line says the app needs JavaScript.
- **Hanken Grotesk, self-hosted.** Its latin and latin-ext variable woff2 files are committed with its licence in `client/src/fonts/`, the latin one preloaded from `index.html` and both hashed into `assets/`, and shown with `font-display: swap`. The build ships the licence as `Hanken-Grotesk-OFL.txt`. The fallback is local Arial with `size-adjust` and ascent, descent and line-gap overrides worked out from the two fonts' metrics, so the swap does not move the text; `fonts.css` names the sources. Hanken Grotesk is under the SIL Open Font License and has tabular figures by default, so amounts line up. It was chosen with the visual identity ([visual-design.md](visual-design.md)), and changing it is still a file and a name.

### The build

`npm run build:client` runs `client/build.ts`, which calls esbuild and writes `client/dist/`, ignored by git:

- **`index.html`** at the top level, with no inline script, no inline style and no `style` attribute. It names its files root-absolute, as `/assets/…`: the server answers any path without an extension with `index.html`, so a relative name would break on a deeper route.
- **`assets/`**: the app's script and stylesheet, the theme script, the font and the icon, each named `<name>-<hash>.<ext>` by esbuild's own hash, so they are cached as immutable. Source maps sit beside what they map and are served like them. The icon is the mark, the yellow `=` key (`client/src/icon.svg`), named by `<link rel="icon">` so the browser does not ask for `/favicon.ico`. The repository is public, so a map reveals nothing that is not already there.
- **`Hanken-Grotesk-OFL.txt`**, the font's licence.

It is careful with what it writes:

- **It empties its output directory only if that is missing, empty, or holds nothing but a previous build.** Anything else is refused, naming what is there, before anything in it is touched.
- **A production build fails on any esbuild warning**, as well as on any error.
- **In watch mode, `index.html` is written after the files it names, atomically**, by a temporary file and a rename. Only then are the hashed files that no current build names removed, so a page loaded at any moment finds what it names. A file already there with the same bytes is not written again, so one the server is reading is never truncated. A later build's errors are printed, and the last good build stays in place.

### Type-checking

- **One `client/tsconfig.json`**, with the DOM's types and Node's, because `build.ts` and the tests run in Node. ESLint keeps Node out of the browser code.
- **It sets `module: "esnext"` with `moduleResolution: "bundler"`**, because TypeScript 6 rejects `module: "bundler"`.
- **The root `tsconfig.json` leaves `client` out**, so the server is checked without the DOM. `npm run typecheck` runs both.

## Development

`npm run dev` runs the client's build in watch mode and the real server under `node --watch`, over the synthetic archive and configuration in `fixtures/`, with `APP_DATA_DIR` and `CLIENT_DIR` under `tmp/dev/`, on `http://localhost:8080`, with `REVISION=dev`. The session secret is made on the first run, through `rotate-session-secret`, and it says so. So are the categories and rules: when `APP_DATA_DIR` holds no `categories.json`, `fixtures/app-data/` is copied into it, a synthetic list and a ruleset for each of the fixture's owner sets, over the counterparties of `fixtures/counterparties.ts`, with plenty left uncategorised for the inbox. It is never copied over what is there, so what is edited while developing is kept. It passes the server only its own variables, so a bank credential in the developer's shell never reaches it. There is no hot reload: after a change the client is rebuilt, and the page is reloaded by hand. The fixture configuration's two invented people log in with:

| Person | Username           | Password                |
| ------ | ------------------ | ----------------------- |
| `mila` | `fx-mila-Qp2w9Lz7` | `fixture password mila` |
| `tom`  | `fx-tom-Hk4r8Vn2`  | `fixture password tom`  |

`mila` owns every account; `tom` owns the joint accounts and the cards. So `mila` has two lenses, `mila` and `mila+tom`, and `tom` has one. Real data is never needed and never available.

- **Firefox or Chrome, not Safari.** The session cookie is `Secure` and `__Host-`. Firefox and Chrome keep it over `http://localhost`; Safari does not, and the login page says the session was not kept.
- **A phone logs in only through `localhost`**, for example with `adb reverse tcp:8080 tcp:8080` on Android. Over the computer's LAN address it shows the pages, but a LAN address over plain http is not a secure origin, so the cookie is not kept.
- **The cookie is not weakened for development**, for either.
