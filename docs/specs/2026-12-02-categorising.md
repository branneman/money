# Spec: categorising

Slice 5c of the build order in [architecture.md](../architecture.md), the first of the four the app's screens were split into on 2026-12-02. Written 2026-12-02, after the screens were sketched in black and white and walked through with both users. Once the slice has shipped this file is history and is not kept up to date.

## Goal

The household can categorise its whole history, and keep up with it in a few minutes a week:

- **an inbox** of uncategorised transactions, one at a time, where one choice either sets that transaction by hand or makes a rule that also catches every similar one, past and future;
- **a transaction table**, with search, filters, sorting and grouping, where exceptions are found and set by hand, many at once;
- **the rules**, in three rulesets (each person's own, and the shared one), in order, with a preview of every change before it is saved;
- **the household's categories**, one list, each with a description and a group.

After this slice the two people can sit down for an evening and work through years of uncategorised transactions, each on their own accounts and both on the shared ones, while 5d is built on top.

## Why now

The household's first decisions (what to set aside for irregular costs, a grocery budget, a holiday budget, what is personal and what is shared) wait on knowing what the past actually cost, per category. Every screen in 5d is a total per category. Categorising years of history is also the household's own work, measured in evenings, so it ships on its own: the two people catch up while 5d is built. See "The first version: homework" in [user-stories.md](../user-stories.md).

Stories in this slice: E1, E2, E3, E4, E11, D9, and the lens switch of F1. E8 (refunds land in the category of the cost) needs nothing of its own: a rule without a direction catches both.

## Approaches considered

### Whose rules

- **One household list.** Both people see and edit every rule. Chosen first, then dropped once the two looked at examples together: the same category is matched differently per person (one person's groceries are not bought where the other's are), many rules make sense for one person only, and rules name counterparties, which is close to the raw data the household chose to keep at arm's length ([ux-principles.md](../ux-principles.md), principle 13).
- **One list with the private rules hidden.** The order of a list half of which is invisible cannot be reasoned about.
- **A ruleset per owner set** (chosen). The accounts each person owns alone have that person's rules, the shared accounts have the shared rules. A private ruleset is seen only by its owner. With two people that makes three rulesets, worked out from `owners` in the configuration, with no new setting.

### Whose categories

- **A list per ruleset.** Fully private, but every total across lenses would need a mapping between lists, which is the problem the homework exists to solve.
- **One household list** (chosen). The three rulesets all choose from the same categories, so totals add up per category whoever's rule set them. The cost: category names are seen by both.

### Hand corrections

- **A rule that lists transactions**, as [app.md](../app.md) designed it (the `transactions` condition). A correction then lives somewhere in an ordered list, where it can be outranked.
- **Overrides** (chosen). A category set by hand on one transaction always wins over every rule, now and after any later change to the rules. Rules are the first pass; overrides are the exceptions. That is how the household described it.

### Where the work happens

- **The server computes**, and the browser asks it for previews. Every preview and every filter becomes a round trip, which works against the instant feel 5b chose, and the browser would still need categorising for the preview.
- **SQLite and a query per screen.** Less data reaches the phone, but every filter is a round trip, and SQLite adds a consistent snapshot before the backup and another restore check in infra, without buying anything in this slice.
- **The server stores, the browser computes** (chosen). The server keeps small versioned JSON documents, checks every save and refuses a stale one. It sends each person their own and the shared transactions, compressed, with their rulesets, overrides and the categories. Categorising, the preview, search, filtering, sorting and grouping run in the browser, through pure functions in `shared`. This is what [app.md](../app.md) and the 5b spec already intended.

### The table

- **A table library with a virtual list.** A dependency, and a recycled-row DOM that is harder to make accessible.
- **Drawing as you scroll** (chosen). Filtering tens of thousands of rows in memory is fast; drawing them is not. The table draws the first rows of the result and more as the reader nears the end. Rows are only added, never recycled, so they stay plain, accessible HTML. No dependency.

### The inbox

- **Grouped by counterparty**, one decision per group. Fast, but a whole group gets one category unseen.
- **One at a time** (chosen). The household wants to be accurate. Each transaction is seen; making a rule from one is still one tap, and the exceptions a rule then gets wrong are fixed in the table.

## The model

### Owner sets

- **An owner set is the `owners` list of an account, as a set.** Its key is the person keys sorted and joined by `+`: `mila`, `mila+tom`. Person keys match `^[a-z][a-z0-9-]*$`, so a set key is safe as a file name.
- **Every account belongs to exactly one owner set**, and so to exactly one ruleset and one list of overrides.
- **A person may read and write the documents of the owner sets they are a member of**, and no other. A set they are not in does not exist for them, as an account outside their lens does not: `404`.
- **A lens in this slice is an owner set the person is a member of** and that has at least one account. A set with only the person in it is shown as "Mine"; a set with others in it as "Ours" (with two people, the household). With one lens, the switch is not shown. Reading other people's accounts comes in 5d.
- **When the configuration moves an account to another owner set**, its transactions follow the new set's rules from the next request. Rules and overrides in the old set that name it are kept, and do nothing: a rule's `accounts` entry for an account outside the set never matches, and an override for a transaction outside the set is never applied. They come back to life if the account does. The same holds when a person is added to or removed from an account, which changes its set's key: the old set's files stay, untouched.

### Categories

One document for the household:

```json
{
  "version": 12,
  "categories": [
    {
      "id": "c-7f3k2q",
      "name": "Groceries",
      "description": "Supermarket, market, bakery. Not toiletries.",
      "group": "day-to-day"
    },
    {
      "id": "c-9d1m4x",
      "name": "Food",
      "description": "",
      "group": "day-to-day",
      "merged_into": "c-7f3k2q"
    }
  ]
}
```

- **`group`** is one of `fixed-costs`, `day-to-day`, `irregular`, `not-spending`, `income` (story E4). The list is fixed in code.
- **Rules and overrides refer to a category by `id`**, never by name. A rename changes nothing anywhere else.
- **Names are unique among the categories in use** (not deleted, not merged), ignoring case and surrounding spaces. A name is required; a description may be empty.
- **Any category can be renamed, regrouped, deleted or merged, and a deletion or a merge can be undone.** The list is meant to change as the household learns what it wants to see.
- **Deleting and merging mark the category; they never rewrite what refers to it.** The other person's private rules and overrides may refer to any category, and nobody may write to them, or see them, but their owner. So:
  - **Deleting A** sets `deleted: true`. A rule whose category is A stops matching, so its transactions fall through to the rules below it, or to uncategorised; an override to A stops applying, so its transaction goes back to its rules. Nothing is lost: **restoring A** clears the mark, and everything that referred to it works again.
  - **Merging A into B** sets A's `merged_into` to B. Wherever A is referred to, B is meant. **Undoing the merge** clears it, and A is a category of its own again.
  - A deleted or merged category is gone from every list and picker except a folded "deleted and merged" section at the bottom of the categories screen, where it can be restored.
- **`merged_into` always names a category in use.** Merging A into B also points whatever was merged into A at B, in the same save, so no chain or cycle can form. Deleting B, when others were merged into it, deletes those too, in the same save. Restoring a category whose name has since been taken is refused until one of the two is renamed.
- **Uncategorised is not a category in the list.** It is what a transaction has when nothing sets one.
- **Either person may change the categories.**

### Rules

One document per owner set, `rules`, an ordered list:

```json
{
  "version": 41,
  "rules": [
    {
      "id": "r-2b8w1c",
      "name": "Summer 2025",
      "category": "c-4h6t0p",
      "match": {
        "date_from": "2025-07-12",
        "date_to": "2025-07-20",
        "takes_from": ["c-7f3k2q", "c-1e5r8y", "uncategorised"]
      }
    },
    {
      "id": "r-5n0a7e",
      "category": "c-7f3k2q",
      "match": { "counterparty_contains": ["supermarket a", "supermarket b"] }
    }
  ]
}
```

- **The rule of [app.md](../app.md)**, with these changes: `category` is a category's `id`; `name` is optional, and is what 5d shows for a trip (a dated rule is the trip, story E5); the `transactions` condition is gone, since overrides replace it; and three conditions are new.
- **The conditions:** `accounts`, `direction`, `counterparty_name`, `counterparty_accounts`, `description`, `amount_min`, `amount_max`, `date_from`, `date_to`, with the meanings app.md gives them, and:
  - **`counterparty_contains`** and **`description_contains`**: a list of phrases; the condition holds when any of them appears, as whole words, in the cleaned-up counterparty name or description (see "Cleaning up text" below). This is what the editor's plain "contains" fields write, and what the inbox writes. `counterparty_name` and `description` stay regular expressions on the text as it is, for whoever switches the editor to one.
  - **`takes_from`**: a list of category ids, and `"uncategorised"`. The rule holds only if the rules **after** it, in the same ruleset, would give the transaction one of these (merges followed). This is what makes a holiday rule take the groceries, eating out, fuel and uncategorised of those days, and leave the salary, the mortgage and the transfers to savings where they were.
- **All conditions must hold.** An empty `match` matches everything.
- **`accounts` may name only accounts of the rule's own owner set.** A ruleset only ever sees its own accounts, so a rule elsewhere could never match.
- **First match wins**, within the ruleset of the transaction's account.

### Overrides

One document per owner set, `overrides`: a category set by hand on single transactions.

```json
{
  "version": 7,
  "overrides": [
    {
      "transaction": { "account": "bnka-joint", "source": "api", "id": "20250714-00001234" },
      "category": "c-4h6t0p",
      "by": "mila",
      "at": "2026-12-02T20:14:05Z"
    }
  ]
}
```

- **Kept as a list**, not an object keyed by identity, so no identity can ever be read as a property name.
- **At most one per transaction.** Setting one replaces it; clearing one removes it, and the transaction goes back to its rules.
- **`by` and `at`** say who set it and when, for the explanation (principle 8). `by` is a person key; it never reaches a log.
- **A transaction may be overridden only in the set of its own account.**

### How a transaction gets its category

A pure function in `shared`, the same in the browser now and on the server in 5d:

```text
category(t) = the override for t, if there is one
              otherwise the category of the first rule, in t's ruleset, that matches t
              otherwise uncategorised
              where a rule or an override whose category is deleted is skipped,
              as if it were not there
              then, if that category is merged, the one it was merged into
```

Alongside the category it returns **why**: by hand (who, when), by which rule, or nothing matched. Every category on every screen can show that (story E3).

### The preview

A pure function: given the transactions of one owner set, its overrides, and its rules before and after a change, it returns the transactions whose category would change, grouped by from and to. A rule edit, a new rule, a move, a deletion and a merge are all previewed this way before they are saved. The preview runs over what the person can see, which is the whole of any set they may edit.

### Cleaning up text

One pure function, used for the `_contains` conditions, the counterparty key and the suggestion alike, so the inbox's counts and the rules it writes always agree: lower case; digits removed; every character that is not a letter (in any script) made a space; spaces collapsed and trimmed. "Shop 1411 Utrecht" and "SHOP-8563, Utrecht" both become `shop utrecht`. A phrase matches when its cleaned-up form appears in the cleaned-up text with a word boundary on both sides: `shop` matches `coffee shop central`, `hop` does not. A phrase that cleans up to nothing is refused.

### A suggestion

For the inbox: among the transactions of the same set that have a category, those with the same **counterparty key** as this one; the category most of them have, how many, and whether by hand or by rule. None, when there are none.

The counterparty key is the cleaned-up counterparty name, so branches of one shop share one key. A transaction with no counterparty name, or one that cleans up to nothing, has no key and no suggestion.

## Screens

Black and white in this slice: structure, words and what each tap does. The visual design comes before 5f. Every word is placeholder copy in `client/src/copy.ts`, as in 5b. Phone first, per the frontend principles in [app.md](../app.md).

### Getting around

- **Four screens: Inbox, Transactions, Rules, Categories**, reached from a menu in the top bar. Each has a path (`/inbox`, `/transactions`, `/rules`, `/categories`); the server already answers any path without an extension with `index.html`. A small router of the client's own, on the History API. No library.
- **The lens switch fills the lens slot** the 5b shell left in the top bar. Inbox, Transactions and Rules follow the lens; Categories is the household's and does not. The chosen lens is remembered on the device, as the theme is, under `money.lens`; storage that fails falls back to the first lens.
- **The start page is the inbox.**

### Inbox

Uncategorised transactions of the lens, one at a time, newest first.

- **A card shows** the date, the account, the counterparty, the amount and the description. Under it, the suggestion if there is one ("Groceries, like 12 earlier ones from this shop you set by hand"), then the categories to choose from: the suggestion first, then the most used, then search.
- **Choosing a category asks how far it reaches:**
  - **Always:** a new rule at the **end** of the lens's ruleset, with the counterparty key as its one `counterparty_contains` phrase, and no direction, so refunds follow (E8). The card shows the phrase and how many uncategorised transactions it would take, and the phrase can be edited first, to `shop` instead of `shop utrecht` for every branch, with the count following. A rule at the end takes only what no earlier rule took, so it can never move a transaction that already has a category, and it needs no further preview. The card then says how many others it categorised ("213 more set to Groceries") and moves on.
  - **Just this one:** an override.
  - Without a counterparty key, only "just this one" is offered.
- **Skip** moves to the next card. A skip is not stored, and a reload shows the card again.
- **The top says how many are left**, and the screen says so when none are.

### Transactions

The table, over the lens (story D9).

- **Search** in the counterparty and the description, ignoring case.
- **Filters:** account, category (uncategorised included), how it was set (by hand, by a rule, uncategorised), money in or out, a date range (a month, a year, or from and to), and an amount range. Each active filter shows and clears in one tap.
- **Sort** by date (newest first by default), amount or counterparty. **Group** by nothing, month, year, category, counterparty or account; each group's header has its count and total, over the whole result, not just the rows drawn.
- **A row shows** date, counterparty, account, category with how it was set (rule or hand), and amount. On a wide screen, the description too, as columns.
- **Selecting:** rows can be selected, and so can "all that match". A bar shows how many are selected and their total, and offers:
  - **Set category, by hand:** an override for each.
  - **Back to the rules:** clear the overrides of the selected.
  - **A rule for these dates**, offered when a date range is filtered. It is how a holiday is done: a rule with the dates, a name ("Summer 2025") and a category, that takes over chosen categories for those days: "12–20 Jul 2025, move Groceries, Eating out, Fuel and Uncategorised → Holidays". When it is made, the categories of the day-to-day group and uncategorised are ticked; the person adds or removes others, and the preview shows exactly what moves. It is placed above every other rule. The selection and the table's other filters do not go into it: only the dates and the chosen categories.
- **Drawing:** the first 200 rows of the result, and 200 more each time the end comes near (`IntersectionObserver`). A new search, filter, sort or group starts again from the top. Totals and selections always cover the whole result.

### A transaction

Tapping a row opens it: every field of the normalised view (the original currency and amount too), the category, and why ("Holidays, set by hand by mila on 2 Dec 2026 · without it: Groceries, by rule 3"). From there: change the category, by hand; go back to the rule; or open the rule that set it.

### Rules

The lens's ruleset.

- **In order**, numbered. Each rule shows its conditions in words, its category, and how many transactions it takes, and how many of those are set by hand instead. A rule that takes none because earlier rules catch everything it matches says so, naming the first such rule.
- **Below the list:** how many of the lens's transactions are uncategorised.
- **Two views:** in order, or grouped by category (read-only: the order is edited in the first).
- **Moving** with ▲ and ▼, by touch and by keyboard. No dragging.
- **Editing a rule:** counterparty contains, description contains, money in, out or both, and folded under "more": accounts (of this set only), amount from and to, dates from and to, counterparty account, and a name. A "contains" field takes phrases, one or more, matched as whole words after cleaning up (`_contains`). A switch makes it a regular expression on the text as it is instead (`counterparty_name`, `description`), for whoever wants one. A dated rule also shows which categories it takes over.
- **Every change is previewed before it is saved**: a move, an edit, a new rule, a deletion. The preview lists the moves, from which category to which with counts, and opens onto the transactions.
- **A new rule from this screen goes at the end**, and can then be moved.

### Categories

The household's list, the same for both.

- **Grouped by group**, in the order fixed costs, day-to-day, irregular, not spending, income. Each category shows its name, its description, and this calendar year's total over what the person can see.
- **Add** a category: name, description, group.
- **Edit:** rename, describe, change the group.
- **Delete**, or **merge into another**, after a preview of what happens to the person's own transactions: how many go to the rules below, to uncategorised, or to the other category. The other person's private transactions can't be counted in this slice, and the confirmation says they may be affected too.
- **Restore** a deleted or merged category from the folded section at the bottom.

### When the other person saved first

Every save names the version it was based on. A stale save is refused, and nothing is lost:

- **Overrides** are applied again on top of the newer version without asking, since each concerns its own transactions. If the other person changed one of the same transactions in between, theirs stands, and the screen says so.
- **A rule change or a category change** is not reapplied silently. The screen says the other person saved meanwhile, shows the newer version, and offers to apply the change again, with a fresh preview for rules.

## The server

### What it stores

In `APP_DATA_DIR`, beside the session secret:

```text
categories.json
rules/<owner set>.json
overrides/<owner set>.json
```

- **A missing file is an empty document at version 0.** The server creates `rules/` and `overrides/` inside `APP_DATA_DIR` when it first writes one; it still never creates `APP_DATA_DIR` itself.
- **Writes go through one queue**, by a temporary file and a rename, as [app.md](../app.md) settles ("Storing what people write"). A save is a whole document with the version it was based on; it is written as the next version, or refused as stale.
- **A file that does not validate** stops the requests that need it with `503`, failing closed, and one log line says which kind of document is invalid, without its contents or its set. It is never repaired or overwritten by the server.
- **All three are private data.** They hold names of people, shops and employers. Like the archive, they are backed up with `APP_DATA_DIR` ([infra.md](../infra.md)) and never belong in this repository.

### Routes

| Route                       | Who       | Does                                                                                                                                                                                                                               |
| --------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/data`             | logged in | The person's lenses (each owner set they are in, its key, its members and its accounts), the normalised transactions of those accounts, the categories, and for each of their sets its rules and overrides, each with its version. |
| `PUT /api/categories`       | logged in | Replaces the categories, given the version it was based on.                                                                                                                                                                        |
| `PUT /api/rules/<set>`      | a member  | Replaces the set's rules, given the version.                                                                                                                                                                                       |
| `POST /api/overrides/<set>` | a member  | Sets and clears overrides in one change, given the version: `{"version": 7, "set": [{"transaction": …, "category": …}], "clear": [{…}]}`. The server fills in `by` and `at`.                                                       |

- **A save answers** `200` with the document as now stored, `409` with the current document when the version was stale, `400` with the list of problems when it does not validate, and `404` for a set the person is not a member of, or that does not exist.
- **The placeholder routes `GET /api/accounts` and `GET /api/accounts/<key>` go**, as app.md said they would when the screens came. The lens tests move to `/api/data`.
- **Request bodies for these three writes may be up to 512 KiB**; every other route keeps 4 KiB. The client refuses, with a message, a selection too large to send in one change.
- **`GET /api/data` is compressed with gzip** from `node:zlib` when the request accepts it, with `Vary: Accept-Encoding`. It is `no-store`, as every API answer already is. No secret travels in a compressed answer: the CSRF token stays in `/api/session` alone, since anyone can put text of their choosing into a transaction's description by sending a cent.
- **Writes are state-changing requests**, with the same-origin check and the CSRF token, as logout is.

### Validation

Through validators in `shared`, split in two, so an ordinary change to the configuration can never lock anyone out of their own rules:

- **The shape of a document** is checked whenever a file is read and at every save: everything below that does not depend on the configuration.
- **Against the configuration** (an account within the set, an override's transaction within the set) is checked only for what a save adds or changes: rules whose id is new or whose content differs from the stored version, and the overrides a save sets. What was valid when it was saved stays saved, and stays inert while it no longer fits.

The checks:

- **Categories:** ids unique and well formed, names required and unique among those in use, groups from the fixed list, `deleted` either absent or `true`, and `merged_into` naming a category in use, never itself.
- **Rules:** ids unique, every `category` an existing category id (deleted and merged ones allowed: they are skipped or resolved), conditions as listed above and no others, `takes_from` naming existing category ids or `"uncategorised"`, every phrase cleaning up to something, `accounts` and `counterparty_accounts` well formed, `accounts` within the set, dates real dates with `date_from` not after `date_to`, amounts whole non-negative numbers with `amount_min` not above `amount_max`, and every regular expression compiling. A pattern is at most 500 characters, and a ruleset at most 2,000 rules.
- **Overrides:** every transaction's account within the set (for those the save sets), every category an existing id, at most one per transaction.
- **The server never runs a rule.** In this slice it only checks that each pattern compiles. Running the patterns of a person on the server, which 5d will need for a reader, brings a pattern's cost with it, and is 5d's to bound.

### Logging

One line per save: the kind of document (`categories`, `rules` or `overrides`), the outcome (`saved`, `stale`, `invalid`) and the new version. Never the set's key, which is made of first names, and never anything from the document.

## The client

- **One request at login, `GET /api/data`**, and from then on everything happens in memory. A save sends one document and takes back what was stored.
- **Nothing reaches the device's storage** but the theme and the lens. No transaction, rule or category is put in `localStorage`, IndexedDB or a cache, and there is no service worker, so a lost phone holds no bank data.
- **Categorising runs in the browser** for every transaction of the person's sets, once at load and again after each change, through `shared`. The preview, the suggestion, search, filtering, sorting and grouping are pure functions too, each tested in Node.
- **No new dependency.** The router, the table and the sheets are the client's own, on React and the platform.
- **Amounts are formatted in one place**, with `Intl.NumberFormat` and the transaction's currency.

## Development

- **A synthetic starting point**, committed under `fixtures/app-data/`: a category list and rulesets for the fixture's owner sets, written by hand over the counterparties in `fixtures/counterparties.ts`, leaving plenty uncategorised for the inbox. `npm run dev` copies it into `tmp/dev/` when nothing is there yet, and never over what is.
- **The fixture people** are `mila`, who owns every account, and `tom`, who owns the joint accounts and the cards. So mila has two lenses, `mila` and `mila+tom`, and tom has one.

## Tests

- **Tier 1, in `shared`:** the category of a transaction (override over rule over nothing, first match wins, every condition, merges followed, deleted categories skipped, and restoring brings everything back); the preview; the suggestion and the counterparty key; text cleanup, and that the phrase made from any counterparty key matches the counterparty it came from, for every counterparty in `fixtures/counterparties.ts`; `takes_from`, including a chain of such rules; each validator, with every refusal named.
- **Tier 1, in `client`:** search, filters, sorting, grouping and group totals; the windowing of the table; how a stale save is reapplied.
- **Tier 2s, the real server** (`server/testing/world.ts`):
  - `GET /api/data` holds exactly the person's sets and accounts; tom never receives mila's own accounts, rules or overrides;
  - a member can read and write a set; anyone else gets `404`, for a set that exists and one that does not, alike;
  - stale saves are `409` with the current document, invalid ones `400` with the problems;
  - the larger body limit holds on the three writes only;
  - gzip is used when accepted, and the answer is the same JSON either way;
  - writes are atomic, and a failed write leaves the previous version;
  - a person removed from an account's owners loses its set on the next request;
  - after an account moves to another owner set, `GET /api/data` still answers, and the old set's rules can still be saved with the rule that names the departed account unchanged;
  - the log lines carry no set key and nothing from a document.

## The security review

The slice ends in a review of what it adds: the owner sets as the line of access for reading and writing, the validators, the larger bodies, compression next to text anyone can choose, and that nothing from one set reaches a person outside it. It is narrower than those of 5a and 5b; the larger one, for reading another person's accounts, comes with 5d.

## Deployment

- **Nothing changes in infra.** `APP_DATA_DIR` is already a backed-up volume; the new files live inside it.
- **Production starts with no categories and no rules.** The household makes its categories in the app first. A proposed list exists in their own preparation, outside this repository.

## Departures and additions

- **[app.md](../app.md):**
  - one rules file becomes a ruleset per owner set, and the categories become a document of their own with ids, descriptions, groups, deletions and merges, both undoable;
  - the `transactions` condition is replaced by overrides, and `counterparty_contains`, `description_contains` and `takes_from` are new;
  - a rule's `category` is a category id, and a rule may have a name;
  - the server does not categorise in this slice ("Computing categories" said it keeps the result in memory): the browser does, for the person's own sets. In 5d the server categorises the accounts a reader may see but whose rules they may not;
  - the routes, the placeholder's removal, and the larger body limit for three writes.
- **[architecture.md](../architecture.md):** "Who writes what" gains the categories and the overrides beside the rules, and the diagram's app data says so.
- **[user-stories.md](../user-stories.md):** E2 ("correcting a category creates a rule or extends one") becomes: correcting sets it by hand, or makes a rule at the end.
- **After the final review**, written into [app.md](../app.md) and [infra.md](../infra.md):
  - "a rule at the end can never move a transaction that already has a category" was wrong: under a takes-over rule that lists uncategorised it can. "Always" previews its moves, saves at once when all start from Uncategorised, and otherwise asks first;
  - a write checks the session before reading the body, so the order is cross-site, session, body, token, set, categories, shape, save; a shape refused at the route logs its one `invalid` line too;
  - a category is deleted or merged, never both, and the validators refuse both;
  - the restore check's parsing of the three documents is an infra follow-up, not yet built.

## Not in this slice

- Reading another person's accounts, and the step before their transactions (5d).
- Trip totals, one-off marks, notes, averages and anything else of 5d. A dated rule can be made here; its total per trip is 5d's.
- Periods from payday to payday (5f). Month and year grouping use calendar months.
- Copying a rule to another ruleset, extending an existing rule from the inbox, and a history of changes.
- The visual design.

## Left open, to the builder

- How ids are made, as long as they are unique, well formed and never reused.
- Exact request and answer shapes beyond what is said above.
- How the server caches documents between requests, if at all.
- The page size of the table beyond the first 200, and how the categories to choose from are ordered after the suggestion and the most used.
- Which categories and rules the synthetic starting point holds.

## What moved while it was built

Everything below is written into the documents that own it. This section is only the record of where the build differed from the text above, or settled what it left open.

- **A save can be refused inside the write queue.** `save`'s `next` returns a document or a list of problems, and the answer gains `{ outcome: "invalid", problems }`, logged as `outcome=invalid`. A change is checked against the stored document inside the queue, so two saves cannot race past the check.
- **The store's types are tied to the kind of document.** `save` and `read` take `DocOf<K>`: categories, rules and overrides each have their own type, so no cast is needed.
- **The store checks what it writes.** A document is parsed again before it is written, with the new version, and refused as invalid if the store itself would not read it back.
- **The three writes check in a different order.** Cross-site, session, body, CSRF token, set, categories readable, shape, save. The spec read the body before the session; the session now comes first, so nobody signed out can make the server read up to 512 KiB, and that refusal closes the connection.
- **The categories are read before the body's shape is parsed.** A `503` for unreadable categories comes before a `400` for a bad shape. Both come after the set check, so neither reveals anything about access.
- **A set key is decoded before it is looked up.** The key may arrive percent-encoded (a `+` as `%2B`); it is decoded, then matched against the owner sets of the person. A set that is not theirs, or has no accounts, is `404`, the same answer either way.
- **Shape refusals are logged,** like the queue's own, with the version stored at that moment: one line for every save attempt.
- **The validators are strict about shape.** Unknown keys are refused, and a message names a position, never a value.
- **Fields have limits.** A category's name is at most 100 characters and its description at most 1000; ids and accounts must match their patterns.
- **A category cannot be both deleted and merged.** The validator refuses the pair, and deleting a category also un-merges those merged into it, so `merged_into` never names a deleted category.
- **Clearing an override is not checked against the person's accounts.** It only removes an entry from the person's own document, and must stay possible for entries left over from an account that has since left.
- **Text cleanup keeps combining marks inside words.** Marks that normalisation cannot compose would otherwise split a word, so a letter and its mark stay together.
- **`takes_from` reads through merges.** An entry naming a merged category holds when the rule below resolves to the category it was merged into, and an entry that resolves to nothing never holds.
- **Categorising cleans each text once per pass.** A transaction's name and description are cleaned the first time a rule asks, phrases are cleaned once per rule, and a chain of `takes_from` rules scans once. At 30,000 transactions and 150 rules this took a pass from 6.3 s to 0.43 s.
- **The server builds each person's override lookup once,** and the client does the same, instead of searching the list per transaction.
- **The Accept-Encoding `q=0` is honoured,** and both the compressed and the plain answer carry `Vary`.
- **The rules and overrides maps in the data answer** are built only over the sets the person has.
- **The development copy of the categories** is made only when `tmp/dev/app-data/categories.json` is absent.
- **The inbox's "Always" phrase must match the card's own counterparty.** Otherwise the new rule would not take the card it was made from, and the card would stay in the inbox. The button is disabled until it does.
- **"Always" shows what it would move, and asks first, when it moves a transaction that already had a category.** The spec said it needed no preview. That premise is false once a takes-over rule above lists Uncategorised: the new rule takes what the rules below leave uncategorised, so the takes-over rule lets go of something it held. Those moves start from a category and are shown before saving; a move with no such effect saves at once.
- **Parked: the notice after "Always"** still says "Set to <chosen>" when a takes-over rule moved the card into its own category. It is wording only.
- **Parked: the inbox compares a new rule against the store of the render,** not the plan's. This is safe today, since the card is disabled while confirming and a lens switch remounts the screen.
- **Screens remount per lens.** A lens switch gives each screen a new key, so nothing held for one lens is applied to another.
- **Store updates are updaters.** `onStore` takes a function from the current store to the next, applied as a functional state update, so a save that finishes after a lens switch or after another save cannot overwrite a newer store with a captured one.
- **A screen can navigate with a hash.** `navigate(screen, hash)` opens the rules screen and focuses the rule with that id, then drops the hash.
- **Sheets are native dialogs,** modal, so the page behind them is inert; Escape closes them and focus returns to what opened them.
- **A category edit's result says why it was refused:** the category is gone, the name is taken, or it is not in use. The screens show the reason.
- **Deleting a category previews across all the person's lenses,** and a stale save shows the category's newer state to apply again.
- **Rule descriptions show amounts as money,** formatted in euros, the household's currency, rather than as minor units.
- **Search is deferred while typing,** so the table keeps up with the keys; the selection is cleared when the query changes.
- **The table's filters take a single value each,** and an amount filter is in euros; mixed-currency totals say so.
- **A person with no lens sees an empty page with the top bar,** rather than a failure.
- **The menu closes on Escape,** and on a narrow screen the navigation is a disclosure.
- **The rules editor keeps conditions it cannot show.** Phrases containing `|`, accounts containing a comma and a takes-over rule without dates keep their stored value unless their own field is edited. Phrases are separated by `|` in one field, with a switch for a regular expression.
- **A rule with phrases and a regular expression on the same text can be deleted in the editor, not changed.** The form cannot show both.
- **The client checks a rule set with `parseRules` before saving,** so a refusal it can predict never costs a request.
- **`docs/infra.md` calls the weekly restore check for the new documents an infra follow-up.** `categories.json`, `rules/` and `overrides/` should each parse as JSON in the restored volume. Infra's check does not do this yet, and this repository does not claim it does.

Left for 5d:

- Bounding the cost of running a person's patterns on the server.
- Reading the other person's accounts.
