# Testing

How this project is tested. Adapted from foerier's testing reference, for a nightly sync and a file import that merge bank transactions into an append-only JSON archive, and an app that shows each person their part of that archive and, later, categorises it by rules.

This is a permanent reference: it stays up to date as the approach evolves.

## Philosophy

Testing is about confidence, not coverage numbers. Catch regressions as cheaply as possible: a test belongs at the lowest tier whose tools can catch the failure.

**Tests must test real behaviour.** A test that cannot be wrong provides no confidence and is noise. Anything that crosses a boundary (the clock, the filesystem, `fetch`, randomness) is injected and replaced with a **real, minimal fake implementation of the interface**, never a mocking-framework mock. The code is already shaped for this: logic is pure functions, and I/O is passed in at the edges.

**The risk here is silent data loss.** A crash is loud and the next night repairs it. A merge that drops, duplicates or overwrites a transaction is quiet, and after two years the bank no longer has the original. The tiers in bold are where that risk is caught. For the app's server the risk is different: a person shown what is not theirs, a login that lets the wrong one in, or a value from the archive in a log line. Tier 2s is where that is caught.

## The pyramid

```text
[T5] E2E smoke            later    one journey through the deployed app
[T4] Contract             later    the deployment, and the real Enable Banking sandbox
[T3] Component            later    only if the client grows UI worth testing apart
[T2s] Server integration  now      the app's server over HTTP, and the built client it serves
[T2] SYNC CONVERGENCE     now      any sequence of fetches converges; nothing is ever lost
[T1] UNIT                 now      merge, normalise, fetch window, import, auth, the shell
[T0] Static analysis      now      tsc, lint, format, fixture freshness, pre-commit
```

Only tiers 0 to 2 are needed for the sync, and Tier 2s for the app's server and the built client. The rest arrive with the screens and the deployment, and are sketched at the end so their place is known.

## Tier 0: static analysis

**Charter:** catch type, syntax and style errors, and drifted generated files, before any behavioural test runs.

- **`npm run check:workspaces`, first and cheapest.** It asserts that every `@money/*` package resolves inside this working tree. A git worktree without its own install resolves them up into the main checkout instead, and then every tier below judges the wrong source tree without erroring. It is the first step of `npm run typecheck`, so the hook and CI both run it. It arrives with the workspaces.
- **`tsc --noEmit`, twice.** Node strips types and never checks them, so this is the only thing that does. `erasableSyntaxOnly` also rejects syntax Node cannot strip. The root `tsconfig.json` checks everything but `client`, without the DOM's types; `client/tsconfig.json` checks the client with them ([app.md](app.md)). `npm run typecheck` runs both.
- **`client/build.ts` takes the `<noscript>` line from `client/src/copy.ts`,** so `copy.ts` and the client modules it reaches are also checked by the root one, without the DOM.
- **ESLint** with `typescript-eslint`, for correctness rules: unused variables, floating promises, unreachable code. A floating promise matters more than usual here, because an unawaited write is a partial write. In `client/src/`, tests excepted, browser code may import no `node:` module, use no `process` and call no `console`. No ESLint plugin checks the rules of hooks: review keeps them, with React's own warnings in development ([app.md](app.md)).
- **Prettier**, formatting only.
- **The dependency rule.** A test reads every workspace's `package.json` and fails if `shared`, `sync` or `server` lists a runtime dependency that is not another workspace, optional and peer dependencies included ([architecture.md](architecture.md)). `client` may depend on other workspaces, and `react` and `react-dom`, the list in `scripts/workspaces.ts`, so a new one fails until it is added there on purpose.
- **The browser-safe entry.** A test walks every file `shared/src/index.ts` reaches and fails, naming the file, if one imports a `node:` module.
- **Fixture freshness.** A test regenerates the synthetic archive in memory and fails if the committed files differ. A hand-edited fixture, or a generator change committed without its output, cannot slip through.

**Whole repo, never just the changed files**, both in the pre-commit hook and in CI. LLM-authored changes tend to leave unrelated files unformatted, and a staged-files-only check would miss that.

**Pre-commit hook:** a plain script in `.githooks/`, enabled with `git config core.hooksPath .githooks`, which the `prepare` script runs on `npm install`. It runs typecheck, lint, format check and the tests, the same commands as CI, with no separate fast path. No Husky: it would be a dependency for one line of configuration.

## Tier 1: unit tests

**Charter:** pure logic, no I/O. The majority of tests, and the first thing written for any new logic.

Covers:

- **the fetch window**: an account with no recorded success, a normal night, missed nights catching up, the year boundary, and UTC date handling;
- **merge**: new, known and unchanged, known and changed (the old version moves to `revisions`), the same id twice in a batch or in storage, and a timestamp without a real time of day;
- **identity**: account, source and `id`, and nothing else. Two transactions that look identical on the same day stay two transactions;
- **partitioning and ordering**: per account and source, by `booking_date` into years, sorted by date and `id`, with a missing booking date as an error;
- **the normalised view**: for API records and for import records through an import format, including the sign of amounts, decimal notation, and which counterparty is the other side;
- **source overlap**: import records on or after an account's API start are left out of the view, whatever order things were done in;
- **import, decoding**: each allowed encoding decodes a file of known bytes to the right text, a byte order mark on a UTF-8 file is dropped, and each mismatch that can be detected is rejected (UTF-8 declared single-byte, single-byte declared UTF-8, a byte order mark of the wrong kind, control characters, a `windows-1252` euro sign read as `iso-8859-15`);
- **import, the table**: quoted cells holding the delimiter, a line break and a doubled quote, both line endings, a missing final one, and each thing refused, by row number: a carriage return that does not end a line (and one inside a quoted cell, which is data), an unclosed quote, text after a closing quote, a quote inside a plain cell, a row of the wrong length, a blank line, a bad header, no rows;
- **import, the rows**: `raw` keeps every column untouched, an account is found by IBAN whatever its spacing and by `import_id` exactly, and a file with an unknown account, a missing or repeated identifier, a date that cannot be read, or anything the view could not read (an amount, a currency, a value date of one space, an original amount without its currency) is rejected whole, with every problem reported together and no cell or header name repeated. Every row that is accepted is then read by the view without error;
- **import, size and odd names**: fifty thousand rows are read without trouble, and a column named like an object's own property is an ordinary column;
- **configuration**: every way the configuration file can be wrong stops startup with a message that names the problem, an unknown field at any level included;
- **validation at the boundary**: each unexpected API shape fails with a clear message instead of being guessed at;
- **JWT construction**: header, claims and TTL, signed with a throwaway key generated in the test;
- **consent**: the warning window and the expired case;
- **the server's pieces**: the hash format, its parsing and the refusal of every parameter scrypt could not derive or that is weaker than the server's; cookie signing, expiry at exactly seven days, a login time in the future, a tampered name, time or signature, and two cookies of one name; the per-person key; the CSRF token; the rate limiter over a moved clock; the hash queue and its limit; the canonical `Origin`; body limits; static path resolution, each way out of the directory included; the lens; the settings, with every bank credential refused; reading a file that changes; and the hidden terminal reader's line buffer;
- **the client's pure modules**, under Node with no DOM: the theme choice from a stored value, nothing stored and an unknown value, with storage whose getter or whose calls throw; the API module over a fake `fetch`, with a `401`, a `429` and every form of `Retry-After`, the CSRF header and the exact bodies of each `POST`, and an answer of unexpected shape, or not JSON, refused; the login form's state, the not-kept session included, and the words for each; the shell's four states and the retry; the British form of amounts, counts and dates, and amounts typed either way; the visual identity's tokens, read from `tokens.css`, for their contrast in both themes and for no red or green, and its copy, for no exclamation mark, no emoji and British spelling ([visual-design.md](visual-design.md)); and the build's pure parts: `index.html` and the refusal of any file it would name outside `assets/`, which output directories are refused, what in one no build writes, and which assets are stale;
- later, **categorising**: first match wins, rule order decides, every condition type, no match gives `uncategorised`, and an invalid regular expression is refused;
- later, the app's **filter, sort and group** functions.

**Tooling:** `node:test` and `node:assert/strict`, as `*.test.ts` next to the code under test, in every workspace, `client` included. The client's components are not tested apart: there is no component-test library and no browser automation (Tier 3 and Tier 5, later). The clock is an injected function returning a fixed instant. No test reads the real time or the network beyond `127.0.0.1`.

**The timezone is pinned.** `npm test` sets `TZ=Europe/Amsterdam`. Bank dates are calendar dates in UTC, and the people reading them are an hour or two ahead of it. Under UTC, a test of that boundary passes against the very bug it exists to catch: a transaction booked on the 1st showing up on the 31st, or the other way round. Pinned to a zone that differs from UTC, the assertion means something. Tests that are about this boundary say so, and use instants just before and after midnight in both zones.

**Logging is behaviour, so it is tested.** Logs may hold counts, dates and keys only, and job output leaves the production host on every run (see [infra.md](infra.md)). `sync/src/leak.test.ts` drives the real commands over transactions with recognisable identifiers, amounts, IBANs, names and descriptions, and with a recognisable key, session, account `uid`s and error texts, captures everything printed, and asserts none of those values appear. It covers runs that work and runs that fail, a page that holds one transaction twice and is refused by the merge, a refused authorisation, `status` in every state, a failed request and a refused start. Each test also checks that the path it scans was actually reached, so a scan of nothing cannot pass. Two things print text from a response on purpose and are outside it: `banks`, and `auth` with `--show-ibans`. The test also drives `import`, as a check, a write and every kind of refusal, over a file whose cells, header names and path are all recognisable, and with a format key nobody configured. The list of non-ASCII characters that `import` prints is asserted apart: each of its lines holds a code point, one character and a count, and nothing else.

`server/src/leak.test.ts` is the server's half, held to a stricter rule: its lines hold counts, route patterns, account keys and fixed texts, and nothing about a person. It drives the running server through good logins, a wrong password, an unknown username, the limit, a full queue, logout with a wrong and a right token, the session, each person's accounts and another's, a tampered cookie, a malformed request, an invalid configuration and an invalid secret, each recovering, and a `500` whose error message holds values from the archive. A second test drives the commands: `serve` refused for a bank credential, `STATE_DIR`, a bad configuration and a missing or invalid secret; `hash-password` succeeding and refusing; `rotate-session-secret`. It plants a recognisable value on every path it scans: every username tried, those of the burst included, the people's keys, every password and every hash, whole and by its salt and its key, every cookie and CSRF token, the session secret, and the archive's values. Each path's own line is asserted present first. It also gives `ben` a savings account he shares with `ana`, into which `ana` pays from her own account, and holds that `ben`'s `/api/data` carries that deposit as a movement, its date, amount, identity and her account's key, and nothing else of her account: none of its other rows, and none of the deposit's names, text or codes. It was seen to fail when a refused login printed its username, a full queue printed the burst's, a failure printed its error's message, and a configuration problem printed the hash it refused.

## Tier 2: sync convergence

**Charter: the signature tier.** It runs the real `sync`, end to end, against a fake bank and a real temporary directory, and proves the two properties the whole project rests on:

1. **Convergence.** However the nights fall, the archive ends up the same. Any sequence of overlapping fetch windows over the same bank history produces byte-identical files.
2. **Nothing is lost.** Every transaction the bank ever returned is in the archive, either as the current version or in `revisions`.

In the archive-format slice these are stated over the pure core, before any sync exists, in `shared/src/archive/convergence.test.ts`:

- **Convergence under revisions.** A bank history whose transactions change over time is synced on a random schedule of nights, applied in time order and ending in a full sync. The result must show the same as one sync of the final state. Revisions are not claimed to converge when they arrive in any order; they do not.
- **Any order without revisions.** For histories whose transactions never change, overlapping batches in any order give the same view, and merging a batch again changes nothing.
- **Source overlap.** The expected visible set is computed from the generated data, never from the code under test, and the view must match it exactly.

With the sync built they are also stated over the real commands, in `sync/src/convergence.test.ts`: a generated bank history, a random schedule of nights, runs that die at a named checkpoint or meet a failed request, and stretches with the account closed in the configuration, ending with lost state and a new authorisation. Because that last backfill would repair a transaction a nightly run had wrongly skipped, the test also checks the archive just before it.

- **Size.** 9 seeds of 20 nights each, crossing a year boundary, with one bank and one account. It takes about half a minute, which is most of the suite's time. Isolation between accounts and between banks is left to the named scenarios.
- **The schedule is biased on purpose.** A night that leaves something in the inbox is usually followed by a change at the bank to a transaction served during that interrupted run. Those are the only schedules in which losing an inbox run loses a version, and chance alone almost never arranges them. Such a night is also often followed by closing the account in the configuration for the next run or two, and then opening it again: only then can nothing but the sweep merge what the run left. The base schedule depends on the seed alone.
- **What it asserts.** Every version the bank's own log says it served is in the archive. The archive holds no version the bank did not serve, and no record's history holds the same version twice in a row. The current version of every record is the last one served. The final archive equals what the bank holds, computed from the generator's own record, and equals the first fetch of a fresh world. And before the final backfill, every transaction that never changed and lies inside the nightly window is already held. After every run with the account closed, every version the bank has served is already in the archive: nothing waits for a fetch that may never come.
- **Coverage guards.** The test fails if its schedules stop exercising what it exists for: runs dying at each of the four checkpoints, failed requests, incomplete runs of two or more pages, revised records, withdrawn records, plain successful runs, runs the sweep merged with the account closed, and runs with it closed that began with a version only the inbox held.
- **The breaks it was seen to fail under**, each on the property's own assertion: dropping an incomplete run, merging only the run just received, ignoring the lookback, merging only the first page of an incomplete run, a sweep that passes over closed accounts, and a sync that does not sweep when no account is fetched. Where a failure lands depends on the requests production makes, so a change to the generator or to how the sync asks means trying the breaks again.

**A run that dies is reproduced with a checkpoint.** The commands call an injected function at four named points between their steps: after a page is written, after the run is received in full, after the data is written, and after the state is written. Production passes one that does nothing; a test passes one that throws at the point it wants. Nothing else about a crash is simulated: the files on disk are exactly what a real one would leave.

These are expressed **property-based**: generate a random bank history and a random schedule of runs (skipped nights, repeated runs, runs on both sides of a year boundary, windows of different lengths, imports of overlapping files in between), run them, and compare the result against a single run over the full history. The normalised view must come out the same whatever the order. The generator is a small seeded PRNG, so a failure prints its seed and replays exactly. No property-testing library is needed for this.

The import has a property of its own, in `sync/src/import/convergence.test.ts`, over the real command and a temporary directory. A generated export for two accounts, with dates on both sides of a year boundary, is cut into three files that together hold every row and three more that overlap them at random. Each file is written in a dialect of its own: some cells quoted and some not, CRLF or LF, with or without a final line ending, its rows shuffled. The files are imported in a random order and one of them twice.

- **Size.** 6 seeds of 40 rows and 7 files each. It takes about two seconds.
- **What it asserts.** Every import exits 0, and the view of the archive equals the generated rows, apart from `first_seen`. The expected view is worked out in the test from what was generated, trimming included, and never through the reader.
- **The cells are chosen to break a careless reader:** the delimiter, a doubled quote, a line break, padding, letters beyond ASCII, an empty cell and a cell of one space; an IBAN in three spellings; and identifiers that the two accounts share.
- **Coverage guards.** The test fails if no file held the delimiter inside a cell, none held a line break inside a cell, or every file ended with a line ending.
- **The breaks it was seen to fail under:** dropping the last row of a file with no final line ending (three of the six seeds; in the others another file held the row), splitting on a delimiter inside quotes, leaving a doubled quote doubled, matching an IBAN only as written, and not trimming in the view (all six seeds each).
- **What it does not generate:** a row that changes between two exports. Revisions through the import are covered by a named scenario, since the reader refuses a repeated identifier and `merge` itself is covered by the properties above.

**A property test is not trusted until it has failed.** Before relying on one, break the code under test in a named way (for example, drop the revision, ignore the date, take the first of two duplicates) and see the property fail. Keep that habit for every new property.

Named scenarios pin the edges a generator reaches only by luck:

- a second run with nothing new leaves every file **byte-for-byte identical**;
- pagination: `continuation_key` is followed to the end, a repeated key stops the account, and a page that fails halfway writes nothing to the archive, while the pages that arrived are merged by the next run;
- a transaction changes at the bank between two runs;
- a transaction disappears from a window it falls inside: kept, and the run exits non-zero for it once (the merge cannot see this; the sync, which knows the window, does);
- a run that dies between the temporary write and the rename leaves the previous file intact;
- a run that dies after receiving pages and before merging is finished from the inbox by the next run, without asking the bank again;
- a backfill that dies halfway keeps the session and the pages it received; `sync` then stores what the bank serves unattended, records no success and fails, every night, until `auth` is run again, which then stores the older history and records the success ([sync.md](sync.md));
- a run received in full with the user present is a success even when an unattended `sync` merges it;
- one bank's consent has expired: the other banks are synced in full, and the run still exits non-zero;
- two consents at one bank, both covering a joint account ([sync.md](sync.md)): each `auth` stores only its own accounts and leaves the other consent's file and session alone; the joint account is fetched once a night, through the consent the configuration names; an expired consent, or one that is gone, stops only its own accounts; `status` reports each consent on its own; `auth <bank>` without a consent lists the bank's consents and takes no lock; a session another consent of the bank stores is never closed, whether handed back to a refused `auth` or replaced by a renewal;
- old state, a `<bank>.json` from before consents were per person: it stops `auth` before the bank visit, fails every consent of its bank in `sync` and `status`, and is ignored at a bank with nothing to fetch; renamed for its consent, it is valid state and the next night asks for a dated window; an entry in it for an account set to another consent is ignored;
- accounts fail separately: one account's error leaves the rest synced, unless it says the consent is gone;
- an error nobody expected stops the whole run and prints only its class and code;
- a run in the inbox that the code cannot read stops its account, and stays;
- what waits in the inbox for an account `sync` does not fetch (closed, left out with `fetch: false`, of a consent that has expired or whose stored state cannot be used, not covered by the consent, or with every account closed) is merged and removed with no state written; a swept run that cannot be read fails only its account, which `failed:` names once even when it had failed before the sweep; an account with nothing waiting is not read; runs under a key the configuration does not name are kept and reported, and an entry that is not an account key is reported without its name;
- a record left in two year files by an interrupted write is repaired before the account is read;
- a lock held by a live run stops `auth` and `sync`, one left by a dead run does not, and `status` ignores it;
- `auth` end to end: a first authorisation, a renewal, a pasted address with another `state`, an account the consent does not cover, an open account with `fetch: false` that it need not cover, two accounts under one IBAN, input that ends at the prompt, and lost state with a completed run still in the inbox;
- `auth` closing sessions: a renewal closes the session it replaced and the next `sync` fetches through the new one, also when the renewal's fetch fails; a first authorisation, a renewal after the previous session expired, and one that hands back the same session close nothing; a close the bank refuses is a note and the renewal still succeeds; a session `auth` refuses to store is closed again, a refused close of it says so, and either way the command exits 1; a refused renewal that hands back the session already stored closes nothing, and `sync` still fetches through it;
- state is written after data, so a crash between the two is repaired by the next run and never skips a window;
- an expired consent exits non-zero, says to run `auth`, and makes no request;
- no PSU headers are sent, asserted on the requests the fake bank received;
- `import`: a check writes nothing, not a directory and not a lock; `--write` stores what the view then reads back; the same file twice leaves every year file byte-for-byte identical; a later export that overlaps adds only what is new; a changed row becomes a revision; a file for two accounts lands per account and per year; rows of a closed account and of one with `fetch: false` are stored like any other; one bad row among good ones writes nothing; a single-byte file is stored as the text it means; a stored record under another format rejects the file; a held lock stops `--write` and not a check; and a record left in two year files stops a check and is repaired under `--write`; a carriage return that does not end a line rejects the file by row; a repair under `--write` prints `recovered`; `hidden=` counts the file's rows on or after the account's API start, and is 0 for an account with no API records; and a record left in two `api/` year files stops the import, with nothing written.

**The fake bank** is a real implementation of the Enable Banking endpoints the sync uses, held in memory and handed to the code as its `fetch`. It holds a transaction history, serves pages with continuation keys, and records the requests it received. It can be told to fail on the nth call. It is not a table of canned responses: the sync asks it questions and it answers from its state, which is what lets the property tests generate histories freely. It lives in `sync/testing/fake-bank.ts`, and returns error responses whose `message` and `detail` are recognisable, so any test can assert that neither was printed. `sync/testing/world.ts` wraps it with a temporary directory and a clock the test moves.

**The fake bank is strict**, because a lenient one would let the commands' tests pass for the wrong reason. It verifies the token on every request: its signature, application id, issuer, audience and lifetime. It records each continuation key it issues, and accepts one only for the same account and the exact same query. It works out a paged answer once, at its first page, so later pages do not shift under a change at the bank. It refuses unknown or malformed query parameters. It deletes sessions, answering an unknown one with 404 and a closed one with 401, and refuses a closed session's accounts.

**A slice that adds a behaviour to the sync adds it to the generator, not only to the scenarios.** A case absent from the generator has no property coverage, however many scenarios name it.

**What this tier cannot prove** is that the fake matches the real API, or that the made-up export formats match real ones. What two real export files showed, by structure alone, is in [sync.md](sync.md). Validation at the boundary limits the damage, since an unexpected shape fails loudly instead of being stored wrong. Closing the gap properly is Tier 4's job.

**`sync/src/cli.ts` is not run by any test.** It is the only edge: it supplies the real environment, clock, network and terminal, and the tests call the function below it with fakes. What covers it is the type-check, and running the commands by hand against the sandbox.

## Tier 2s: the server over HTTP

**Charter:** the real server, listening on a free port of `127.0.0.1`, over a temporary `APP_DATA_DIR`, a configuration and an archive the test writes, and the test's clock. Requests go through `node:http`, so headers, status codes, cookies and closed connections are what a browser would get. It proves that a person logs in only with their own username and password, sees only their own accounts, and is refused everything else in a way that tells them nothing.

**The test world** is `server/testing/world.ts`. It builds the handler the way `serve` does, through `server/src/serve.ts`, and keeps every line the server prints. Two invented people, `ana` and `ben`: `ana` owns one account alone and one with `ben`, and the archive holds a few records in each. Their passwords are hashed once per process with the real parameters, since the cost is part of what is tested; the suite can afford a few seconds. Each request has a keep-alive agent of its own, so a `Connection: close` in a reply is the server's, not the client's. The world can rewrite the configuration, rotate the secret and move the clock while the server runs.

Covers, one file per subject (`server/src/handler.*.test.ts`):

- **login**: the cookie and exactly its attributes; a wrong password and an unknown username answered alike; a real username in another case, with a space around it, and a person's key typed as the username, refused; the sixth failure `429` with `Retry-After`, for a real username and an unknown one alike, the right password included, while another username is served; a success clearing the count; the window ending; a username of 65 characters never counted and one of 64 counted; a full queue answered `503`; a username locked while its logins wait checked no further, also when the queue is full; `413` and `415` closing the connection;
- **sessions**: the cookie refused at exactly seven days and accepted a millisecond before; a tampered cookie; a person named `__proto__` or `constructor`; a cookie under the old secret after a rotation; one issued before the person's username or password changed; one for a person since removed; and the other person's session surviving each of those; logout;
- **cross-site requests**: a missing, empty or wrong token, another person's, and one of an earlier cookie; a foreign `Origin`, `null`, none, `Sec-Fetch-Site: cross-site`, the wrong content type; each refused, on login and on logout, with nothing changed;
- **lenses**: each person sees exactly their accounts in `/api/session` and their owner sets, transactions, rules and overrides in `/api/data`, their own closed accounts, and the movements of their savings accounts, `ben` those of the savings he shares with `ana` including her deposit from her own account, with that account named in `otherAccounts` and none of its transactions; an unreadable pots document makes that person's data `503` and no one else's; another's owner set and an unknown one answer the same `404` and body; taking an owner away takes effect on the next request, without a new login;
- **reloading**: a configuration that is invalid JSON and a secret that is too short each fail closed, `/health` and login included, are logged once across many requests, and recover on a valid file;
- **headers**: every security header, and `no-store` where it belongs, on an API answer, a login, `/health`, `/version`, a static file, a `404` and a `405` under `/api/` and outside it, and a `500`;
- **static files**: a hashed file, its content type and its caching; `index.html` for `/` and a path without an extension; an escape decoded once; a directory, a missing file and an extension not served; a segment over 255 bytes and a path too long for the filesystem; `/api/` paths that are not routes; an empty client directory; and each way out of the directory refused;
- **the commands** (`server/src/main.test.ts`): `serve` refusing to start with each missing setting, with an `EB_*` variable or `STATE_DIR`, with a sync-only configuration, a missing file or directory, a `CLIENT_DIR` without `index.html`, and without a secret, then serving with everything valid and printing its startup line; a malformed request answered `400` with the headers; a handler that fails answered `500`; `hash-password` on a terminal and without one, and each refusal; `rotate-session-secret` writing an owner-only secret that parses.

**The breaks it was seen to fail under**, each applied alone: no cross-site check on login, and none on logout; no token check on logout; a lens that returns every account; `403` for another person's account where an unknown key is `404`; the last good configuration served when the new one is invalid, and the same for the secret; no limit check before the queue, and none inside it; `413` and `415` without `Connection: close`; a path segment over 255 bytes, and a path too long for the filesystem, answered `500`; and the server without its handler for malformed requests. The world itself was corrected once by such a break: without an agent, Node's client sends `Connection: close` on its own, and the test passed with the server's own removed.

**The built client, over the real server** (`scripts/client-build.test.ts`). One production build is written into the world's client directory, and served. The build writes `index.html`, `Hanken-Grotesk-OFL.txt` and `assets/` and nothing else, the licence equal to the committed one. `/` is `index.html`, `no-cache`, with the CSP. Every script, stylesheet and font `index.html` names is served with its content type; every hashed file under `assets/` is immutable; every file the build wrote is served. Neither `index.html` nor a stylesheet names another origin, and the stylesheet opens with the cascade layers' order, which it was seen to fail without. `scripts/client-watch.test.ts` runs one development build in watch mode into a temporary directory, and checks that what it reports is what is on disk, that `index.html` names files that exist, and that it stops.

**What this tier cannot prove** is anything a browser decides: how it holds the cookie, whether it enforces the Content Security Policy on the bundle as the test reads it, CSRF from the real login page. Those are checked by hand in a browser, as the client's spec lists, until Tier 5 exists. Nor the front door: that the `Host` arrives intact is proved by the first login through it ([infra.md](infra.md)).

**`server/src/cli.ts` is not run by any test**, as `sync/src/cli.ts` is not. The terminal it reads a password from is the one path no test reaches; the line buffer under it is tested, and the command is tried by hand on a real terminal.

## Test data

Three kinds, never mixed, and **never real**. This repo does not hold real bank data in any form: not in files, not in fixtures, not in a test's inline literals. That includes the shape of a real bank's export file: import tests use a made-up format for a made-up bank.

- **Tiers 1 and 2: factory functions** with defaults and overrides, in `shared/testing/`. A test reads as `aTransaction({ booking_date: "2025-12-31" })`: the field under test and nothing else. The library grows one function at a time.
- **Tier 2: generated histories**, from the seeded generator described above.
- **Tier 2s: a small world per test**, written by `server/testing/world.ts` through the real store.
- **The app's development and its later tiers: the synthetic archive** in `fixtures/archive/`, about 9,100 records (8,834 transactions in the view) in 55 year files over ten of its eleven accounts at two made-up banks, both sources, written by the generator (`fixtures/household.ts`, `freelance.ts`, `events.ts`, `world.ts` and `generate.ts`) through the real merge, in the same format production writes. `household.ts` is what the household did, `freelance.ts` Tom's work and spending from his own account, and `events.ts` the builders of a posting that both use. Three accounts are closed, the savings accounts the API does not reach are configured with `fetch: false`, and savings interest is paid only on a positive balance. The new joint savings, `bnkb-joint-savings`, is reached by no route, neither the API nor an export, so it has no records of its own and its balance is counted only from the other sides of its transfers; `fixtures/archive.test.ts` holds that every account a route reaches has records, and that this is the one no route reaches. It deliberately contains the awkward cases: revised transactions, identical-looking pairs, foreign currency, missing counterparties, merchant names that vary in spelling, transfers that appear on both accounts, and nights where the sync was down.
- **The household's story**, for the screens that look back. The history starts mid-month, on 12 January 2019, and 2020 has its lockdowns: no restaurant or bar takes anything, and the year's holiday is at home. Mila is salaried and Tom freelances, with a lean stretch in 2023 and a large project paid in 2025. The household has one-offs: a car in 2023 and a kitchen in 2025, paid from the joint savings it saved toward them, Mila's laptop and a gift from her parents, and Tom's bike. Tests in `fixtures/archive.test.ts` hold the story: Mila's income is steady and Tom's flexible over the twelve months before `MORNING_AFTER`, the morning `npm run dev` and the demo film pin the client to, Tom's 12-month averages of money in and out cross, and Ours' cross with the one-offs and never without them. `fixtures/app-data.test.ts` holds the same split and crossings over the categorised rows, as the screens count them. It also holds the trips of Ours: eight summer holidays, each with its booking but one left out on purpose, and two short breaks, with no overlap and every payment in the set; that Mila's lens has months into and out of savings and Ours has months out of the joint savings; and that what Mila pays into the joint savings is between lenses and so is not counted as moved to her savings, nor is a move between her two savings accounts. `fixtures/recurs.test.ts` holds what recurs: the generator plants each series the detection must find, among them the municipal tax as one yearly payment in March, the water board as a second yearly payment from the same office in October, a newspaper that stops after June 2025, an insurance that turns from monthly to yearly in January 2025, and the roadside membership with one extra payment at another amount in August 2024; the test finds exactly those, by counterparty, rhythm and whether ended, and none of the decoys (weekly groceries, a shop visited now and then), and holds that every other run the random shopping makes has ended. The joint set's list of what recurs dismisses a streaming subscription.
- **The savings, for Pots.** The bank switch moves the old joint savings through the joint account, `bnka-joint-savings` to `bnka-joint` and on to `bnkb-joint-savings`, before `bnka-joint` is emptied into `bnkb-joint`. From the switch on, each of Mila and Tom pays €400 a month, "Sparen buffer", into the new joint savings from their own account, and Tom's hourly rate is raised from 2026, so his margin stays above what he now saves. The joint savings pay for things by transfers out to the joint account, on 17 July, 20 August and 14 September 2026, each the day before what it pays for. They earn interest each quarter, on 30 June and 30 September 2026, which reaches no file. Mila moves €500 between her two personal savings accounts on 10 August 2026, both with exports, so two own rows pair. The generator keeps each account's balance and the interest it credited (`simulation()` in `household.ts`), and `fixtures/savings.test.ts` holds the movements counted from the committed archive against them: the joint savings have no row of their own, their balance from the other sides is the generator's less its interest, Mila's two personal savings' balances are the generator's, both people pay into the joint savings and the joint savings pay out to the joint account, the old joint savings reach the new one through the joint account, and the transfer between Mila's savings accounts is one movement of each, known by the other's row. The blind spot, a transfer between two savings accounts neither of which has rows, is a unit test's, not the fixtures'.
- **The hand-written pots**, `fixtures/app-data/pots/mila+tom.json` and `mila.json`, are checked by `fixtures/app-data.test.ts` against the real code (`parsePots`, `potsChangeProblems` and the client's `potsState`) over the archive, on `MORNING_AFTER`. Each is valid as a change to an empty document. The joint set started on 1 July 2026, with Irregular costs, whose monthly amount is what What recurs sets aside, a Buffer that fills up to an amount and a New car, a plan, a move with a note, and the draws of the transfers out but the last, on 14 September, which waits; the start's holds leave something in no pot; July is filled whole and September falls short; and its check at the end of September corrects both quarters' interest, so the balance is the generator's, and without it the generator's less the interest. Mila's set started on 1 July 2026 with Irregular costs only; nothing is drawn out of her savings after the start, so nothing waits, and her balance is the generator's. Tom's set has no savings account, and no pots document.

Change the archive by changing the generator and running `npm run fixtures`. Never edit a year file by hand.

The generated `fixtures/config.json` names two invented people, with invented usernames and passwords hashed at the real parameters, and every account's owners. A test logs each of them in. [app.md](app.md) lists the logins for `npm run dev`.

Merchants, insurers, utilities and public bodies are real company names, because realistic grouping needs them. The household, its people, employers, account numbers and every payment institution among the counterparties are invented. No counterparty names a bank. A few invented merchants carry the prefix a card-terminal provider puts before a name, as statements do. A test holds the generated archive to one committed list of known counterparties, `fixtures/counterparties.ts`, so a new name is a deliberate addition, and an entry nothing uses fails as well. Card rows have no counterparty, so the first line of their text is held to a list in the same file.

The generator writes its files with plain `node:fs` after emptying the directory, not through the store, because the store refuses to delete.

Every generated IBAN has check digits `00`, which no valid IBAN can have, so no generated account number can belong to anyone. A test asserts this.

The archive's `raw` shape is the `Transaction` schema from Enable Banking's API reference, not an observed bank response. That reference requires only the amount, the credit/debit indicator and the status; every other field is optional, `entry_reference` and `booking_date` included. Fields the generator has no basis to invent are null throughout, so nothing can come to depend on them, and the contents of the remittance lines and transaction codes are invented. When a redacted real sample exists, the generator is corrected to match its shape, by hand and without copying values.

## Stored-format compatibility

The archive outlives every version of the code, and nothing in it is ever rewritten wholesale. So the record format must stay readable forever.

When the record format changes, the old format gets a small frozen fixture under `shared/fixtures/formats/`, and a Tier 1 test asserts the current code still reads it and merges into it correctly. Capture the fixture in the same change that alters the format; one taken later is taken from a format that has already drifted.

## The image

`scripts/check-image.sh <image>` runs a built image the way the host will: `money` with no command fails with the sync's usage line and the server's, a command without configuration names what is missing, the image runs as uid 1000, `/data`, `/state` and `/app-data` are the image user's and writable by it, `/app-data` is mode `700`, `/app/client` holds exactly `Hanken-Grotesk-OFL.txt`, `assets` and `index.html` and nothing in it is writable by the image's user, `/app` holds the source, the built client and the workspace links and nothing else, `node_modules/@money` holds exactly `server`, `shared` and `sync`, no test, fixture, environment file, `.tsx` source or nested `node_modules` is in it, an import check reads a mounted file of invented rows with a configuration of invented banks and a key generated for the run, and an explicit `STATE_DIR` given to `money` reaches the sync rather than being replaced by the default.

Then the server, started as the host starts it. `money hash-password` hashes a password generated for the run; a configuration of one invented person and one account is mounted read-only beside an empty archive; and a detached container runs `money rotate-session-secret`, then `money serve`. Requests are made from inside that container with Node's `fetch`, since it has no network. `/health` must be `200`, `/version` must name the revision in the image's label, a login with the password must be `204` with a `__Host-session` cookie, and one with a wrong password `401`. Then the client: `/` must be `200`, `text/html`, with the Content Security Policy `/health` carries; `index.html` must hold no inline script and no inline style; and every `src` and `href` in it must be a path on this origin that answers `200` with a script, stylesheet, font or image type. Last, the image must set neither `DATA_DIR` nor `STATE_DIR`, and `money serve` must refuse to start with `EB_PRIVATE_KEY` or `STATE_DIR` set, naming it.

Every `docker run` in it uses `--pull=never` and `--network none`, so a mistyped image name fails instead of pulling another image, and nothing it runs may need a network. A run whose output it captures ends in a `FAIL` line naming the check, never a silent exit. It finds the repository root from its own path, so it runs from any directory.

CI runs it on every push, and again before publishing from `main`. Locally: `docker build -t money:local . && scripts/check-image.sh money:local`.

It was seen to fail when test files were let into the image, and when the development tools were installed into it. Since then also when `/data` was not the image user's, when a nested `node_modules` was let in, when the image it was given did not exist, and when a run whose output it captures failed. Of the server's steps, only the login's has been seen to fail, and under a changed expectation rather than a broken image. Of the client's, the `/app/client` listing was seen to fail against the one-stage image, before the Dockerfile changed; the others have not been seen to fail.

What it does not assert yet: that a `DATA_DIR` given to `money` wins over its default, as an explicit `STATE_DIR` is shown to.

What it does not prove: anything about a host, a volume, the schedule or the backup. Those are the infra repo's, and are checked there.

## Later tiers

Not built yet. One line each, so their charter is settled before they are needed:

- **Tier 2s, what comes with the screens.** Query results, saving rules, and refusing a save based on an outdated version, added to the tier above.
- **Tier 3, component.** Only if the client grows UI that is worth testing apart from the server. The shell has none: its logic is in pure modules Tier 1 tests, and a component-test library would be a dependency asked for first.
- **Tier 4, contract.** Two targets. The Enable Banking sandbox, to prove the fake bank still matches the real API. And the deployed app after each deploy, to prove what a local run cannot: the front door, the login through it with the `Host` intact, the read-only mount.
- **Tier 5, E2E smoke.** One journey in a real browser: log in, filter, group, read a chart.

The Android app is tested in its own way ([android.md](android.md)). Its decisions are pure Kotlin, tested on the JVM with JUnit: the update manifest, versions, the check interval, the checksum and the download that keeps nothing unverified, and which addresses stay in the WebView. `scripts/android-release.test.ts` covers the release's version arithmetic and manifest. What only a phone shows (the WebView, back, installing an update) is a checklist run by hand on both phones.

No tier ever runs against production bank data. The deployed tiers use the app's own surface and a dedicated login.

## CI

On every push and pull request, and, all but `android`, gating the image publish:

| Tier     | Job                                                                        |
| -------- | -------------------------------------------------------------------------- |
| 0        | `static-analysis`: typecheck, lint, format check                           |
| 1, 2, 2s | `tests`: `npm test`, which includes fixture freshness                      |
| image    | `image`: builds the image and runs `scripts/check-image.sh` over it        |
| android  | `android`: the app's JVM unit tests, lint and debug build, no secret       |
| publish  | `publish`: on `main` only, after the three above; see [infra.md](infra.md) |

## Running everything locally

```sh
npm run typecheck && npm run lint && npm run format:check   # Tier 0
npm test            # Tiers 1, 2 and 2s, and fixture freshness; pins the timezone
npm run dev         # the client, rebuilt on change, and the real server over the fixtures, on port 8080
npm run build:client   # the client's production build, into client/dist/
npm run fixtures    # regenerate fixtures/archive/ after changing the generator
```

## Status

| Piece                                    | State                                                   |
| ---------------------------------------- | ------------------------------------------------------- |
| `tsc --noEmit`, ESLint, Prettier         | in place                                                |
| Fixture freshness and archive invariants | in place (`fixtures/archive.test.ts`)                   |
| Pre-commit hook                          | in place (`.githooks/pre-commit`, set by `npm install`) |
| Pinned test timezone                     | in place (`npm test`)                                   |
| Workspace-link check, dependency rule    | in place                                                |
| CI                                       | in place                                                |
| Tier 1 and Tier 2 suites                 | in place for `shared` and `sync`                        |
| Tier 1 and Tier 2s suites                | in place for `server`                                   |
| Tier 1 suites and the build test         | in place for `client`                                   |
| Image check                              | in place (`scripts/check-image.sh`)                     |
| The Android app's JVM tests and lint     | in place (`android/`, [android.md](android.md))         |
