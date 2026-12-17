# Sync and import

How transactions get into the archive. Two writers, each with its own subdirectory per account:

- **`sync`** fetches from banks through the Enable Banking API, nightly and unattended.
- **`import`** reads a file exported from a bank's website, by hand, for history and accounts the API cannot reach.

What they write is defined in [archive-format.md](archive-format.md).

```text
Bank  <--------- consent via `auth <bank> <consent>`
  |              (manual, per person, at most every 180 days)
  | PSD2
  v
Enable Banking              bank's website
  |                              |
  | REST                         | export file
  v                              v
sync (nightly)              import (by hand)
  |                              |
  v                              v
<account>/api/<year>.json   <account>/import/<year>.json
```

## Commands

| Command                  | Run by      | Does                                                       |
| ------------------------ | ----------- | ---------------------------------------------------------- |
| `auth <bank> <consent>`  | the user    | Starts or renews one consent at a bank, then backfills.    |
| `sync`                   | the nightly | Fetches, merges and writes, for every consent and account. |
| `status`                 | either      | Consent expiry and last successful sync, per consent.      |
| `banks <country>`        | the user    | The bank names Enable Banking lists for one country.       |
| `import <format> <file>` | the user    | Checks an exported file; with `--write`, merges it too.    |

`money` also takes the server's three commands, `serve`, `hash-password` and `rotate-session-secret`, which the sync does not know: with no command, `money` prints the sync's usage line and then the server's ([app.md](app.md)).

`auth`, `sync` and `import --write` take a lock in `STATE_DIR`, so only one of them writes at a time. `status`, `banks` and an `import` that only checks take none.

Under the lock, and before any request, `auth` and `sync` prove that `DATA_DIR` can be written where a fetch writes first, and `import --write` does the same before it reads the archive: they create `DATA_DIR/.inbox` if it is absent, write a dot-prefixed file in it, and remove it. Startup checks only that the directory exists, and everything before the first page only reads, so without this a data volume mounted read-only would be found after the bank had answered. A failure says `DATA_DIR cannot be written`, with the error's code, and never the path.

Every command exits non-zero on any failure, with a message that says what to do. The exit code is 0 or 1.

## Configuration

**Environment variables** hold what is secret or specific to one machine: `EB_APP_ID`, `EB_PRIVATE_KEY` (the PEM file, base64-encoded), `EB_REDIRECT_URL`, `CONFIG_PATH`, `DATA_DIR`, `STATE_DIR`, `LOOKBACK_DAYS` (default 30) and `CONSENT_WARN_DAYS` (default 14). The two numbers are whole, 0 or more. `.env.example` documents each one.

`DATA_DIR` and `STATE_DIR` must exist. Neither is ever created, so a missing mount is an error and never an empty archive.

Every command checks all of this at startup, in two stages, and stops at the first stage that finds something. First the environment: every problem in it is reported together. Then, once the environment is sound, the two directories and the configuration file: every problem there is reported together. A message names a variable and never repeats its value. A mount this user is not allowed into is reported the same way, as `CONFIG_PATH names a file this user cannot read`, `DATA_DIR cannot be reached by this user` or `STATE_DIR cannot be reached by this user`: the setting is named, and the path never is.

**A configuration file**, at `CONFIG_PATH`, holds what is structured: the banks, the accounts, the import formats, and the app's people and who owns which account.

```json
{
  "banks": {
    "bnka": { "aspsp": { "name": "Example Bank", "country": "NL" }, "consents": ["alex", "sam"] }
  },
  "accounts": {
    "bnka-current": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000001",
      "consent": "alex",
      "owners": ["alex"]
    },
    "bnka-joint": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000002",
      "consent": "alex",
      "owners": ["alex", "sam"]
    },
    "bnka-sam": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000004",
      "consent": "sam",
      "owners": ["sam"]
    },
    "bnka-card": { "bank": "bnka", "import_id": "1234", "owners": ["alex", "sam"] },
    "bnka-savings": {
      "bank": "bnka",
      "iban": "NL00BNKA0000000003",
      "fetch": false,
      "owners": ["alex"]
    },
    "bnkb-current": {
      "bank": "bnkb",
      "iban": "NL00BNKB0000000001",
      "closed": true,
      "owners": ["sam"]
    }
  },
  "imports": {
    "bnka-export": {}
  },
  "people": {
    "alex": { "username": "<generated>", "password": "scrypt$N=131072,r=8,p=1$<salt>$<key>" },
    "sam": { "username": "<generated>", "password": "scrypt$N=131072,r=8,p=1$<salt>$<key>" }
  }
}
```

- **`banks`**: one entry per bank, with the exact name and country Enable Banking lists it under. Read the name from `banks <country>`, which prints what `GET /aspsps` lists; never guess it.
- **`counterparty_from_description`**: optional, on a bank and on an import format. Set it when the source often gives no counterparty, such as a card payment with no creditor and only a description line that starts with the shop's name. When a transaction from that source has no counterparty name, or one of whitespace alone, the view reads one from the first line of its description ([archive-format.md](archive-format.md)). The source's own name always comes first. `true` uses the default: the text up to the first run of two or more whitespace characters, `^(.+?)\s{2,}`. `{ "pattern": "<regular expression>" }` uses a pattern of its own, which must compile (with the `u` flag) and have exactly one capturing group; a problem with it names the field, never the pattern. Left out, the source behaves as before. **Deploy the image before adding it to the production configuration:** an older image refuses a field it does not know, and every command then stops.
- **`consents`**, on a bank: the consents given at it, one for each person who logs in there, by key (`[a-z0-9-]+`). A consent is given by one person and covers only the accounts that person can see, so two people who share a joint account and each hold one of their own need two consents at that bank, and both cover the joint account. The list may not be empty, and names no consent twice. A key belongs to its bank: `bnka`'s `alex` and `bnkb`'s `alex` are two consents. Consent keys are not `people` keys, though the same short names will usually do, and they appear in output as account keys do. A bank with no account to fetch needs no `consents`.
- **`consent`**, on an account: the one consent of its bank that fetches it, which must be one the bank lists. Every fetched account names one, a joint account included: it is fetched through that consent only, and the other consent that covers it ignores it. When that consent lapses, the joint account stops with it, and `status` has said so for `CONSENT_WARN_DAYS` before. An account that is not fetched may keep its `consent`, held to the same check, so a closed account keeps the record of how it was fetched. A listed consent that no fetched account names is passed over by `auth`, `sync` and `status`, as a bank with nothing to fetch is.
- **`accounts`**: one entry per account key. `iban` is how the account is recognised in a consent, and in an export file. `import_id` is what an export file calls the account when that is not an IBAN. An account with only an `import_id` is never fetched.
- **`closed`**: the account is kept and shown, and never fetched again.
- **`fetch`**: `false` for an open account that the API cannot reach, or is not asked to. A bank may keep a savings account behind a current account and leave it out of every consent; each of its movements also appears on the current account it is linked to. Such an account keeps its `iban`, so `import` still finds its rows, but `auth` does not require the consent to cover it, `sync` never fetches it, and `status` leaves it out. It is `closed` without the claim that it is closed: what waits for it in the inbox is swept, as for a closed account. Left out, it is `true`.
- **`savings`**: `true` for a savings account, optional and `false` when left out, a boolean like `closed` and `fetch`. It changes nothing in the sync or the archive: the app counts a transfer between own accounts that has a savings account on one side as moved to savings ([app.md](app.md), Between own accounts).
- **`imports`**: import formats by key, as described in [archive-format.md](archive-format.md).
- **`people`** and **`owners`**: the app's, and optional for the sync. `people` holds one entry per person, keyed by a short readable name, with the `username` they log in with and their `password` hash; `owners` on an account names the people who may see it, by those keys. The sync ignores both, and a file without them is as valid as one with them. When they are present, the validator still checks their shape for every command: a key of lowercase letters, digits and `-` that starts with a letter, a username of 1 to 64 letters, digits, `-`, `_` and `.` that no one else has, a password that is a non-empty text, nothing else in an entry, and owners that name known people, none twice. What the server requires beyond that, and the format of a hash, are in [app.md](app.md).

- **Keys.** Bank keys and import format keys match `[a-z0-9-]+`, like account keys.
- **Identifiers.** An `iban` or an `import_id` that is present must be a non-empty text, even when the other one is valid. No two accounts may share one. IBANs are compared as `auth` and `import` match them, without spaces and case, so one IBAN written two ways is still shared: a row or a consent would otherwise match two accounts.
- **Unknown fields are refused**, at every level: a section, a bank and its `aspsp`, an account, an import format and each of its column objects, and `counterparty_from_description`. A mistyped field would otherwise read as an optional one left out, and yield nulls without a word. The message names the field only when it is made of lowercase letters and underscores, so an account number typed where a field belongs is never repeated.
- **An import format's `id` column may be named by no other field of that format**, its `sign` column included. Identifiers appear in messages, so the identifier may not also be the account, the amount, a counterparty or a description. A hashed `id` is exempt: a hash repeats none of its cells. Its `delimiter` may not be a double quote or a line ending.
- **An import format's `id` and `currency` each take one of two shapes**, a column or a hash, a column or a value, and holding both or neither is an error. A `sign` names its column and both its values. [archive-format.md](archive-format.md) has the three in full.
- **Messages never contain a value from the file.** They name keys and fields. An unknown bank is reported without its name, and an entry whose key is malformed is named by its position, such as `accounts, entry 2`. A person is always named by position, as `people, entry 2`, never by key or username.

The file is validated at startup, and anything wrong with it stops the command. Both containers read it; neither writes it. The real file names real banks and accounts, so it lives with the production configuration. This repository holds only a made-up example, which the tests use.

One Enable Banking application serves all banks. It is registered once, in production mode, with every account linked to it in the Control Panel. Enable Banking is a registered account information service provider (AISP) supervised by the Finnish FIN-FSA, and the application runs in its _restricted production_ mode: free for personal use, limited to the accounts linked to the application. Linking whitelists an account; it does not authorise anything.

## Authorising: `auth <bank> <consent>`

Interactive, run by the user in production, at most every 180 days per consent, by the person whose consent it is. Each consent is authorised, renewed and stored on its own: a second person's `auth` at a bank leaves the first person's consent as it was.

`auth <bank>` without a consent lists the consents the bank's entry names, as `auth needs a consent: auth <bank> <consent>, where <consent> is one of: ...`, and exits 1. It takes no lock and makes no request. An unknown bank or consent is refused without repeating what was typed, and a consent through which no account is fetched has nothing to authorise.

1. Read the bank's entry from `GET /aspsps` by its exact configured name and country. It gives `maximum_consent_validity`, in seconds, and the PSU headers the bank lists as required, which are printed. Start an authorisation (`POST /auth`) for a personal consent, for transactions only, lasting that long, and print the URL.
2. The user approves with the bank. The browser lands on the redirect URL; the page does not load, which is expected. The user pastes the full URL back. If the input ends without an answer, as it does without a terminal, the command fails with "no address was given", exits 1 and releases the lock.
3. Verify `state` and exchange the code for a session (`POST /sessions`). The session's `valid_until` must be an RFC 3339 time, with `Z` or a numeric offset and a real calendar date. Anything else stops the command. It is stored as a UTC timestamp in whole seconds.
4. Match the session's accounts to the configured ones by IBAN, ignoring spaces and case. Only the consent's own accounts are matched: the fetched ones (open, with an `iban`, and not `fetch: false`) that name it as their `consent`. One of them that the consent does not cover, or covers without a `uid`, is an error that names it, and nothing is stored. So is a configured account whose IBAN matches more than one account in the consent: `auth` never picks one. Accounts in the consent that are not its own, being unconfigured or set to the bank's other consent, are counted as `ignored` and left alone. The session exists at the bank by now, with access to transactions until it lapses, so `auth` closes it (`DELETE /sessions/{id}`) before it stops, rather than leave one more open for every retry. After the error's lines it prints `The consent just given was closed again.`, or, when the bank will not close it, `The consent just given was not closed, and ends by itself on <date>: <reason>.`, where `<reason>` is the error's own message. A session that is one already stored, for this consent or for another consent of the bank, is not closed, and neither line is printed: the bank gave nothing new, and closing it would end a consent the nightly sync still fetches through. A bank that still has one person logged in may hand that person's session to the other. Either way the command exits 1 with its error.
5. Store the session, its expiry and the account mapping under `STATE_DIR`, in the consent's own file.
6. **Fetch at once**, before returning. See below. If a fetch fails here the session is already stored, and the command exits non-zero and names the accounts not fetched in full. It says to run `auth` again now, and why: see "When the first fetch is not whole", below. An error the code did not expect stops the command as it does anywhere, but the same line is printed first, naming every account of the consent, since the user has been to the bank and must learn that the consent is kept.
7. **Close the previous session** of this consent, after the fetch and whatever its outcome among the failures the code expects. It is closed only if the consent had stored state before, that session's id differs from the new one, no other consent of the bank stores it, and its `valid_until` is still in the future: an expired session has nothing left to close. It comes after the fetch because a bank may serve older history only while the user has just been there, and that time is not spent waiting on an answer about the old session. A close that works prints `previous-closed bank=<bank> consent=<consent>`. A close that does not, an `ApiError` or no answer from Enable Banking, is a note and not a failure: `The previous consent was not closed, and ends by itself on <date>: <reason>.` Some banks may close the old consent themselves when a new one is given, and then the close fails on every renewal while nothing is wrong. Neither changes the exit code, which is what the fetch decided. If the fetch stopped on an error nobody expected, nothing is closed.

**A known risk, accepted.** If a bank hands back the same underlying consent on a renewal, closing the old session revokes the new one too. `auth` still exits 0, the next `sync` says the consent is gone, and every later renewal does the same. Neither the fake bank nor the sandbox can show whether any bank behaves so, and asking Enable Banking whether the new session is still authorised may not reflect what the bank did, so no guard is built. If it happens the nightly failure is loud, and the answer is a code change, such as a way to renew without closing.

**`auth <bank> <consent> --show-ibans`** prints, after step 3, the IBAN of every account in the consent, each as JSON on a line of its own. It is the only place any command prints an IBAN, and only when asked. It exists for the sandbox, where a test account's IBAN cannot be known beforehand and the configuration needs it. Never use it where output is collected.

A renewing `auth`, like `sync`, exits 1 when a stored record is newly missing from a window that should hold it.

**What can be found out before the bank visit is.** Before step 1, `auth` reads the state that is already there for the consent, and refuses old state for the bank (see State), and for each account it is about to fetch does what the fetch does first anyway: repairs a record left in two year files, reads the account's API records, and lists the runs in its inbox. State the sync cannot use, a year file it cannot read, or an inbox run that is not what the sync wrote, therefore stops the command before the user goes to the bank, with the message the fetch would have given. Nothing is merged at this point, and nothing is written unless a record needed repair.

**A token per request.** The user may take longer at the bank than a token lasts, and a deep backfill may too, so no token is kept: each request carries one minted for it.

## The backfill

Under PSD2, a bank may serve older history only while the user has just authenticated, and afterwards only the most recent 90 days. Some banks go further and allow the full history to be fetched once. So the fetch that follows an authorisation can reach further back than any later one, and may not be repeatable.

- An account with **no recorded success** is fetched over the longest period the bank will give (`strategy=longest`, no dates), by whichever command reaches it first. `auth` fetches every account immediately, so for a new account that is the fetch with the user present. Only a fetch with the user present, which is `auth`'s, may record that first success. One by `sync` is merged and kept, records nothing, and fails the account with `<account>: fetched without a first success, so the bank gave only what it serves unattended. Run: auth <bank> <consent>`, every night until `auth` has been run.
- "No recorded success" rather than "no records": a backfill that died halfway, or a lost state volume, must get the deep fetch again. A renewal for an account that has a success fetches from it, like a nightly run.
- `auth` decides this from the state as it finds it. An account that had no recorded success then is asked for the longest period, even when a completed run left in the inbox has just recorded one. So after lost state, `auth` always reaches as far back as the bank gives.
- The first authorisation at a bank is not a test run. Do it only when the sync is finished and tested.

Whether a deep backfill needs the PSU headers that mark the user as present is not yet known. See Open questions.

### When the first fetch is not whole

If `auth` ends with an account not fetched in full, **run `auth <bank> <consent>` again, at once, before the nightly job runs.** The command says so:

```text
The consent is stored. Not fetched in full: bnka-current. Run auth bnka alex again now: only then can the bank be asked for the whole history. Until then the nightly sync stores only what the bank serves unattended, and fails.
```

The reason is what the nightly `sync` does with such an account. It has no recorded success, so `sync` asks for the longest period, but by then the bank no longer treats the user as present and gives only what it serves unattended. That is merged, so nothing the bank sent is lost, but it is not recorded as a success: if it were, every later `auth` would be a renewal with a dated window, and the older history would never be asked for again. So the account fails every night, with a line that says to run `auth`, until a fetch with the user present completes. A run's marker says whether the user was present.

What arrived before the failure is not lost either way: the pages are in the inbox, and whichever command runs next merges them.

One case where the dated window is harmless: a completed run left in the inbox records its success when it is merged, so if `auth`'s own longest fetch then dies, the next `sync` sends a dated window for that account. The archive already holds the earlier history in that case, from the runs before the state was lost.

## Fetching: the inbox

Every fetch, backfill or nightly, has two phases, so that nothing a bank returned can be lost between receiving it and merging it. The inbox is the only way data moves from the first to the second: the merge reads pages from disk, never from memory, so a fresh fetch and one left by a run that died take the same path.

```text
$DATA_DIR/.inbox/<account key>/<run>/
  1.json  2.json  ...     the pages, as received
  complete.json           the marker
```

`<run>` is the run's start time, `YYYYMMDDTHHMMSSZ`.

1. **Receive.** Each response with status 200 that parses as JSON is written, as received, by temporary file and rename, before the next page is requested. Any other response is not a page and is not kept. When the last page is in, the marker is written: the run's start time, its window, its page count, and whether the user was present: `auth`'s runs are, `sync`'s never.
2. **Merge.** A run is merged into the year files, page by page, and then removed. Runs are merged oldest first. Merging one page at a time means that a transaction that changed at the bank between two pages becomes a revision instead of a contradiction.

Before fetching, whatever the inbox already holds for the account is merged first:

- **A completed run** is merged as if it had just been fetched, and its success is recorded with the start time in its marker, unless it asked for the longest period without the user present; see The backfill. The bank is not asked for it again.
- **An incomplete run is merged too.** Each page present is whole and is what the bank sent, and a partial batch cannot do harm, because the merge never deletes. No success is recorded for it and no missing-record check is made. A half-finished backfill's pages therefore reach the archive.
- **A run the code cannot read stays, and stops its account**, every night, until the code is taught to read it or the user removes it by hand. Fetching past it could put revisions in the wrong order; removing it would discard something a bank sent. The account's failure is followed by a line that names the way out: the run's name, that it stays in `.inbox/<account>/<run>` and stops the account until it can be read, and that nothing has been removed. That holds for a page that fails validation, a page the merge refuses, and a run whose pages or marker are not what the sync wrote.
- **A page the merge refuses is reported by run and page, never by identifier.** The one thing the merge can still refuse on a validated page is a transaction that appears on it twice with different contents. The message says that, and names the account, the run and the page number. It does not name the transaction: the identifier has come from a response and is stored nowhere yet, and the line is printed every night for as long as the run stays.
- **What waits for an account that is not fetched is swept by `sync`, after the consents.** That is the inbox of every configured account whose fetch the run did not begin: one that is closed, has no `iban`, or has `fetch: false`; every account of a consent that has expired, or has no stored state or state the sync cannot use, and of a bank with old state; one the stored consent does not cover; and those passed over after an error that says the consent is gone. An account whose fetch began has had its inbox merged already, or has failed before its inbox could be merged, and is left alone.
  - **A sweep merges and removes, and touches no state.** A record left in two year files is repaired first, as before a fetch. Then every run is merged, oldest first and page by page, and removed once its data is written, exactly as the drain before a fetch does it, with the same `merged` line. No success is recorded and no missing-record check is made, even for a completed run. The account's state may be gone, since a renewal keeps only the accounts it covers, and a success recorded for an account nobody fetches would mean nothing. An account that is fetched again later loses nothing by it: its window starts from the success before, or it is backfilled.
  - **An account with nothing waiting is not read**, so files of a closed account that the code can no longer read do not fail it.
  - **What the sweep cannot merge fails as a drain's does.** A run the code cannot read, or a page the merge refuses, stays where it is, the same two lines are printed, and the account is added to `failed:`, so the run exits non-zero. An account that failed earlier in the run, as one the consent does not cover, is still named there once. A sweep never stops another account.
  - **Runs under a key the configuration does not name are kept and reported.** For each directory in `.inbox` that is not a configured account and holds at least one run, `sync` prints `<key>: <n> run(s) wait in .inbox/<key> for an account the configuration does not name. They are kept; nothing has been removed.`, adds the key to `failed:`, and exits non-zero. They are not merged: which account they belong to is what the configuration no longer says.
  - **A name is printed only if it is a valid account key** (`[a-z0-9-]+`), since a name nobody validated may not be printed. Any other entry of `.inbox`, a file, or a directory with something in it, prints `.inbox holds an entry that is not an account key. It is kept; nothing has been removed.`, once for each such entry, and `.inbox` is added to `failed:`. An empty directory is not reported, and names starting with a dot are skipped, as everywhere in the inbox.
  - **Only `sync` sweeps.** `auth` merges the inbox of the accounts it fetches, and no other. `status` reads no inbox: once `sync` has merged what it can, the only runs left waiting are ones `sync` reports every night.

Details that matter when something goes wrong:

- **"As received" means the text the response decodes to as UTF-8.** A byte order mark is dropped, and a byte sequence that is not valid UTF-8 becomes U+FFFD. The inbox is a buffer against a run dying, not a forensic copy.
- **A merged run is removed in two steps.** Its directory is renamed to `.removed-<run>` and then deleted, and any `.removed-*` left by an earlier removal is deleted first. A run is therefore whole or hidden, never half there. Names starting with a dot are never listed as runs or pages.
- **Durability.** Pages, markers and state are written to a temporary name, flushed, and renamed. The directory is not flushed after the rename, so the guarantee is against the process dying, not against power loss. The ordering relied on spans three directories: the year files, the state and the inbox.

## The nightly run: `sync`

The run first proves that `DATA_DIR` can be written (see Commands). If no account is fetched (open, with an `iban`, and not `fetch: false`), it sweeps the inbox (see Fetching: the inbox) and then stops, printing the line `status` prints in that case (below) and exiting non-zero. A configuration in which no account is fetched is the one where waiting pages would otherwise never be merged. Anything the sweep failed is named after that line, as `failed: <names>`. Every request carries a JWT minted for it. Then, for each consent, ordered by bank and then consent key, and each account that is fetched through it:

1. Repair a record that an interrupted write left in two year files ([archive-format.md](archive-format.md)), and merge whatever the inbox holds.
2. Fetch booked transactions from _last successful sync minus `LOOKBACK_DAYS`_ through today, following `continuation_key` until it is absent. Because the window is anchored on the last success, missed nights catch up on their own. An account with no recorded success is asked for the longest period instead.
3. Send no PSU headers. The run is unattended.
4. Merge, as defined in [archive-format.md](archive-format.md). Record the success in `STATE_DIR` only after the data is written. The success is the run's **start** time, so a transaction booked while the run was in progress falls inside the next window.

**Last, after every consent, the sweep.** The run merges what waits in the inbox for each configured account it did not fetch, touching no state, and reports what waits under a name the configuration does not hold. What it fails is added to `failed:`. See Fetching: the inbox.

Then:

- **Consents fail separately, and so do accounts.** An expired consent, or an error on one account, does not stop the others, including another consent at the same bank. The run finishes them, then exits non-zero and names what failed: an account by its key, and a consent as `<bank> <consent>`, as it is typed after `auth`. A consent known to have expired makes no request at all. An error that says the consent is gone stops the rest of that consent's accounts.
- **That holds for failures the code expects:** an API error, an expired or absent consent, a response that fails validation, state the sync did not write. An error it did not anticipate, such as a filesystem error or a bug, stops the whole run, later consents included, and exits non-zero.
- **Missing records.** A stored record whose date lies inside a completed window and that the fetch did not return is kept, and makes the run exit non-zero, **once**: the account's state remembers which ids are missing, and only a newly missing one alerts. It means a bank withdrew a booking or changed an identifier. The line that reports it is printed before the state is written, so a run that dies between the two has said it, and the next run, which finds the ids not yet remembered, says it again. A backfill makes no such check, since its reach is not known.
- **No clamp.** If a bank refuses a window that reaches further back than it serves unattended, the account fails with a message that says to run `auth`.
- **A consent near its end** is logged by `sync` when it expires within `CONSENT_WARN_DAYS`, and that does not change the exit code. In production a line nobody reads is useless, so it is `status` that exits non-zero inside that window. See below, and [infra.md](infra.md).
- **Logs hold counts, dates and keys only.** No amounts, account numbers, names or descriptions. The handler at the top prints a message only for the project's own errors. Any other error prints its class and code and nothing else, because a filesystem error carries a host path and a JSON syntax error quotes the text it failed on.

## State

One file per consent, `$STATE_DIR/<bank key>.<consent key>.json`, written by temporary file and rename, and validated when read. Neither key can hold a dot, so the name is never ambiguous.

```json
{
  "session_id": "00000000-0000-4000-8000-000000000000",
  "valid_until": "2027-04-09T10:00:00Z",
  "accounts": {
    "bnka-current": {
      "uid": "00000000-0000-4000-8000-000000000001",
      "last_success": "2026-10-11T03:00:00Z",
      "missing": []
    }
  }
}
```

- `auth` writes the session, its expiry and each `uid`. A renewal replaces those and keeps `last_success` and `missing`.
- `last_success` is absent until the account's first completed fetch has been written.
- **State is written after the data it describes.** A run that dies between the two leaves a completed run in the inbox, and the next run records the success without asking the bank.
- **Losing it loses nothing permanent.** After a new `auth`, every account is fetched as far back as the bank gives, into the existing archive.
- A file that is not what the sync wrote fails its consent, with a message that says to remove it and run `auth`.
- An account's `last_success` and `missing` live in the file of the consent that fetches it. Moving an account to another consent in the configuration means the new consent's next `auth` finds no success for it and fetches its whole history, with the user present. An entry for it left in the old consent's file is ignored, and dropped at that consent's next renewal. An entry for any account that does not name the file's consent is ignored the same way.

### State from before consents were per person

Until 2026-12 a bank had one consent, stored as `$STATE_DIR/<bank key>.json`. That file, for a bank that has an account to fetch, is **old state**: `auth`, `sync` and `status` each refuse the bank on finding it, before reading anything else of it, with one line that names the file by its key and gives the fix:

```text
bnka: state from before consents were per person is stored for this bank. Rename bnka.json to bnka.<consent>.json, for the consent it was given under, and run auth for the bank's other consents.
```

`sync` fails every consent of that bank, names each in `failed:`, and sweeps its accounts; `status` exits non-zero; `auth` stops before the bank visit. The fix is the rename, not a delete: the old file is the session of whoever last ran `auth`, with that person's `uid`s and `last_success`, so under the new name it is valid state for their consent, which goes on working without a bank visit and without repeating the full-history fetch. The check stays: it costs one look per fetching bank, and a stale session can then never sit unnoticed beside the files that replaced it.

A bank with nothing to fetch is not checked. It needs no `consents`, so there is nothing to rename its file to, and nothing reads its state. Its old file is left alone and may be removed by hand.

### The lock

`auth`, `sync` and `import --write` take `$STATE_DIR/lock`, which holds the process id of the run, and release it when they end. The store assumes one writer per account and source; without the lock, a manual run overlapping the nightly one could overwrite what the other had just written.

- **A lock whose process is alive stops the command**, with a message that says so. An `import` that only checks takes no lock and is not stopped.
- **A lock whose process is gone is taken over.** So is one whose content is not a plain positive integer.
- **It is never seen empty.** Its content is written to a temporary file that is then linked to the lock's name, which fails if the lock exists. `STATE_DIR` must therefore be on a filesystem with hard links.
- **Taking over** renames the lock aside, and checks that what was moved is what was judged stale. If it is not, it is put back and the command stops.
- **Releasing** removes the lock only if it still holds this process's id.

One limit, stated plainly: **the lock only excludes runs that share a process-id namespace.** Whether a holder is alive is judged by its process id, and a lock naming the command's own id is treated as stale, because ids repeat inside a container. If the nightly job and a manual `auth` each run as process 1 in separate containers over one `STATE_DIR`, neither excludes the other. How the commands are run is the host's decision; the requirement is in [infra.md](infra.md).

## Checking: `status`

Makes no request and takes no lock. For each consent, as `<bank> <consent>`, it prints the date the consent ends and the days left, and for each account fetched through it the date of its last full fetch. An account that is closed, has no `iban` or has `fetch: false` is not listed.

It exits non-zero when a consent that has an account to fetch is not stored, has expired or expires within `CONSENT_WARN_DAYS`, and when old state is found for a fetching bank. The exit code is the warning.

It also exits non-zero when no account is fetched through the API at all, because each account is closed, has no `iban`, or has `fetch: false`, and says so: `no account is fetched through the API: each is closed, has no iban, or has fetch set to false`. `sync` does the same, before any request, once it has swept the inbox. Without that, a configuration that reaches no account would print nothing and pass every night, which is how a production configuration with its accounts left out first looked.

## Listing banks: `banks <country>`

Takes a country as two capital letters, such as `NL`. Makes one request, `GET /aspsps` for that country, takes no lock and writes nothing. It prints each listed bank's name on a line of its own, as JSON with its quotes, which is exactly what a bank's `name` in the configuration file must hold. It exits non-zero when nothing is listed for the country.

`auth` matches a bank by name and country exactly, capitals and spaces included, and says to run `banks` when it finds no match. Which banks are listed depends on the application: a sandbox application is shown sandbox banks.

The names come from a response and are printed, so this command is for a terminal. It is never part of the nightly job, whose output leaves the host.

## Bank constraints

These differ per bank. The sync assumes the strictest case and reads a bank's real limits from the API where it can.

- Only **booked** transactions are archived. Some banks never return pending ones.
- Unattended access reaches back a limited time, as little as **90 days**.
- Consent lasts **180 days** at most, and renewing it needs the user.
- At most **four unattended fetches per day** per account.
- PSD2 covers **payment accounts**. Savings accounts are often not exposed, and credit cards are frequently run by a separate issuer. Those accounts are reachable by import only.

## Enable Banking details

- **JWT:** RS256, header `kid` set to the application id, claims `iss: "enablebanking.com"`, `aud: "api.enablebanking.com"`, `iat` and `exp`. The API allows a lifetime of at most 24 hours. A token is minted for each request, valid for an hour, so a command that runs longer than that, as an `auth` can, never sends an expired one.
- **One address.** Sandbox and production share `https://api.enablebanking.com`. Which one a request reaches is decided by the application the token names.
- **Account `uid`s live only as long as their session** and change with every new consent. They are session state, never identity.
- **Dates:** `date_from` and `date_to` are UTC dates.
- **Booked only.** Transactions are requested with `transaction_status=BOOK`, and anything else that arrives is skipped and counted.
- **`strategy=longest`** is sent without dates. It ignores `date_to`.
- **Amount sign:** `transaction_amount` is unsigned; `credit_debit_indicator` gives the direction.
- **Redirect URL** must be HTTPS. The registered one is `https://localhost/auth-callback`.
- **Validate on arrival.** Each response is checked for the fields the code reads, by type as well as presence. One of an unexpected shape fails its account, or stops `auth`. A booked transaction without `entry_reference`, or without a `booking_date` that is a real date, is such a response.
- **Numbers.** A page holding a number that JSON would write back differently is refused, since the stored copy would then differ from every later fetch. The rule is for pages only, because only pages are stored: the list of banks, an authorisation and a session are parsed as plain JSON, so a number in a field nobody reads cannot refuse a session after its one-time code is spent.
- **The list of banks.** Only the entry asked for is checked. Any other entry is passed over, including one that is not an object.
- **No answer.** A request that fails without a response is reported as no answer, with the error's name when that is a plain word, such as `TimeoutError`, and otherwise its class.
- **Paging.** A `continuation_key` the bank has already given during the same fetch stops the account with an error. Following it would never end.
- **Errors.** A failed response is reduced to its HTTP status and its `error` code. Its `message` and `detail` are never kept. `EXPIRED_SESSION`, `REVOKED_SESSION`, `CLOSED_SESSION` and `SESSION_DOES_NOT_EXIST` mean the consent is gone.
- **No retries, and a time limit on every request.**

## Import: `import <format> <file> [--write]`

Run by the user in production: copy the exported file to the host, run the command in the sync container, delete the file. The file never passes through this repository.

Without `--write` the command checks the file and prints a summary, so the result can be looked at first. With it, the command does the same and then writes. An import is permanent, like everything in the archive.

1. The format key must be configured. If it is not, the command fails and lists the keys that are.
2. Read the file. A path that names no readable file fails with the error's code, and the path is never repeated.
3. Decode the file with the encoding the import format names, checking it as described below.
4. Read the table, and then its rows, as described below. Anything refused ends the command, having written nothing.
5. For each account in the file, merge its rows into what `<account>/import/` holds, by the same rules as the sync.
6. Print the summary.
7. With `--write`, write each account through the store, in the order of the account keys.

Nothing is written unless the whole file is accepted: every account is merged before any is written. Writing is still one account at a time, so a process that dies between two accounts leaves the first written. Running the command again finishes it, because importing the same file twice changes nothing.

`import --write` holds the lock from before it reads the archive until it ends, so what it merges into is what it writes over. A check takes no lock and proves nothing writable: it never waits for the nightly run.

The exit code is 0 for a check that accepts the file and for a write that completes, and 1 for anything else.

### Checking the encoding

A file read with the wrong encoding still produces text, just with the wrong letters, and that text would be stored for good. The single-byte encodings accept any byte, so decoding alone never fails for them. The import therefore checks:

- **A file declared single-byte that is valid UTF-8 with multi-byte characters, or starts with a UTF-8 byte order mark, is rejected.** Real single-byte text almost never forms valid UTF-8 by accident.
- **A file declared UTF-8 that is not valid UTF-8 is rejected.** A UTF-8 byte order mark at its start is dropped: it is not part of the first header name.
- **A file that starts with a UTF-16 byte order mark is rejected**, whatever is declared.
- **Decoded text containing control characters is rejected**, other than tab and line endings. This catches bytes that have no meaning in the declared encoding. U+0080 to U+009F count as control characters: they are what a `windows-1252` file read as `iso-8859-15` gives for the characters the two do not share, the euro sign among them.
- **Every column the format names must be present in the header, exactly.** A header containing an accented letter doubles as a known-answer test.
- **The summary lists every distinct non-ASCII character found, with a count.** An `iso-8859-15` file read as `windows-1252` decodes without complaint, and no check can tell. A stray `¤` where a `€` belongs is visible in that list.

### The file's dialect

- **The first row is the header.** Nothing may come before it or after the last row.
- **Cells may be quoted with double quotes**, as RFC 4180 describes: a quoted cell may hold the delimiter, a line break and a doubled quote, which stands for one. No other quote character is read.
- **CRLF and LF both end a row.** A line ending at the end of the file ends the last row and starts no empty one. A carriage return that is neither, outside a quoted cell, rejects the file with its row's number. Inside a quoted cell it is data.
- **Nothing is trimmed, skipped or repaired.** Refused, each named by its row's number: a quote that is never closed, text after a closing quote, a quote inside a cell that did not start with one, and a row whose number of cells differs from the header's, which includes an empty line. Also refused: a header name that is empty or used twice, a header with no rows, and an empty file.
- **Rows are numbered as a person counts them**, with the header as row 1. A row that spans lines counts once.

### Which account a row belongs to

The cell of the format's `account` column is matched against the configured accounts: an `import_id` exactly, or an `iban` once spaces are removed and case is ignored, as `auth` matches. A row that matches no account rejects the file. One file may hold rows for several accounts.

### What is checked in a row

- **The account**, as above.
- **The identifier:** the cell of the `id` column, as it is, or the hash of the columns the format lists. An empty one rejects the file. So does one that appears twice for the same account, whether or not the two rows are identical: this is stricter than `merge`. Under a hash, that is two rows identical in the listed columns.
- **The date:** read with the notation the format names. It becomes the record's `date`.
- **Everything the view reads:** the row must be one the normalised view can read ([archive-format.md](archive-format.md)). That is the currency and the amount, with its sign cell where the format names one, and also a value date, an original amount and an original currency where the format names them. A value date of one space, or an original amount without its currency, rejects the file. Nothing of this is stored apart from `raw`.

The reason is that an import is permanent and the view is all-or-nothing: a stored record the view refuses is an error for every reader of the archive, and could only be answered by changing the format or the code. So the reader asks the view itself, and accepts exactly the rows it reads. The text fields cannot fail: they are trimmed, and a blank one is absent.

Every problem that can be found without stopping is reported together, up to twenty, so one check shows what is wrong with a file and not only its first row. A message names a row by its number and a column by the format's field, such as `amount` or `description, column 2`. It never repeats a header name or a cell.

### What it stores, and when it refuses

Import is safe to repeat. Importing the same file twice changes nothing, and overlapping exports merge by identifier. That matters for accounts the API cannot reach, where a fresh export every so often is the only route.

- **A row that differs from what is stored under its identifier becomes a revision**, as with the sync. The summary counts these as `changed`.
- **A stored record with one of the file's identifiers, imported under another format, rejects the file.** `merge` keeps a record's format key when it revises it, and the new `raw` would be described by the wrong format.
- **A record left in two year files by an interrupted write** is repaired first under `--write`, as the sync repairs an API source ([archive-format.md](archive-format.md)), and says so with the `recovered` line the sync prints. A check that meets one stops with the store's message, since a check writes nothing.

Where an import overlaps what the API has fetched, both are stored and the reader prefers the API. See [archive-format.md](archive-format.md).

### What it prints

```text
import-account account=bnka-current rows=412 new=380 changed=0 unchanged=32 hidden=12 from=2021-01-04 to=2024-12-31
import-account account=bnka-joint rows=95 new=95 changed=0 unchanged=0 hidden=0 from=2021-02-01 to=2024-12-30
import-characters distinct=2
  U+00E9 é 14
  U+20AC € 3
import-checked format=account-export accounts=2 rows=507 written=no
Nothing was written. Run the same command with --write to import.
```

- **One line per account**, with the first and last booking date in the file for it.
- **`hidden` is the number of the file's rows for that account that the view will leave out**: those dated on or after the account's API start ([archive-format.md](archive-format.md), "When both sources cover the same day"). They are stored all the same. An account with no API records has no API start and shows `hidden=0`. It is information only: it never refuses a file or changes the exit code, since an export that overlaps the API's reach is normal. It is as of now: a later, deeper backfill moves the API start earlier and hides more of what is already stored, and nothing is rewritten when it does.
- **`import` reads the account's `api/` year files to count it**, a check and `--write` alike. It never writes or repairs `api/`, which only the sync writes. So an `api/` the reader refuses, a record left in two `api/` year files included, stops the import with the reader's message, and the next nightly `sync` repairs a doubled record. A check takes no lock, so one run while the nightly sync is writing can meet such a record in the moment between two of its writes, and stop. That is rare, and running the check again clears it.
- **`changed` should be 0 on a first import.** Anything else, on a file from the same bank as before, is worth a look before `--write`. Under a hashed identifier that lists every column, `changed` is always 0, and a row the bank has reworded since an earlier export counts as `new`: a `new` count on a range already imported is the thing to look at instead.
- **The character list is the one thing printed that is not a key, a date or a count.** It holds single characters with their code points. `import` is run by hand, at a terminal.
- With `--write`, each account also gets an `import-written` line with the number of year files written, the last line says `written=yes`, and the closing sentence is left out.

The power-loss and single-writer limits of what both commands write are stated in [archive-format.md](archive-format.md).

## Open questions

Each needs a real response or a real file to answer. None can be settled from documentation.

- **Does every bank supply `entry_reference`, and is it stable?** Fetch the same period on two different days and compare.
- **Does `strategy=longest` unlock a bank's one-time full history?** The first production backfill will show how far back it reached.
- **Are PSU headers needed for a deep backfill?** They assert that the user is present, which is true during `auth`, but there is no browser to take them from.

Settled on 2026-10-14: an unattended longest-period fetch that completes does not count as an account's first success (see The backfill).

### What the sandbox showed

On 2026-10-13 the commands were run against one sandbox bank with one account: `auth`, `sync` twice, and `status`. A sandbox bank is not a real bank, so none of the three questions above is closed by it.

- **Every response was accepted as the code expects it.** The list of banks, the start of the authorisation, the session with its `valid_until`, and five pages of transactions passed validation unchanged. The consent was given for 180 days.
- **The identity held between fetches a minute apart.** `auth` stored 366 transactions from three pages. Each `sync` that followed asked for a 30-day window and found its 31 transactions unchanged: none added, none revised, none missing. So each had the identity and the exact `raw` it had before. That says nothing yet about two different days.
- **The longest period was served without PSU headers.** The bank lists `psu-ip-address` as required; none is sent, and the fetch that follows the authorisation was served in full. How far back it reached in dates was not read.
- **The fake needed no correction.** No place was found where the real API differs from it. A page held more than a hundred transactions.
- **Not observed:** whether the two dates of a window are inclusive, how the last page marks its end, a consent that has expired, and any error response.

The pass also showed what a first run cannot know, and three things were added for it: `banks <country>`, the count of accounts when a configured account is not in the consent, and `auth --show-ibans`. [sandbox.md](sandbox.md) is the walkthrough.

### What two real export files showed

The import format schema was designed from documentation. On 2026-10-13, before the import was built, the owner ran a profiler over two real export files. It printed their structure with every letter, digit and non-ASCII character masked, and no file name. No header name or value of either file is recorded anywhere in this repository.

- **Both fit the schema as it was.** A header on the first row, one delimiter, one signed amount column, an identifier column the owner confirms is unique and stable, and date notations the code already read. No lines surround the table.
- **One quotes every cell, and holds the delimiter inside cells.**
- **One has cells that hold a single space.** That is why the view trims text cells ([archive-format.md](archive-format.md)).
- **One wraps a text cell in single quotes**, which the reader does not treat as quoting. If such a cell ever holds the delimiter, its row has too many cells and the file is rejected. A quote-character setting is added to the schema if that happens.
- **Not observed:** more than one transaction per file, so nothing is known yet about repeated identifiers, other currencies, or how a long export ends.
