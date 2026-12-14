# Rules in three tabs

Date: 2026-12-14. A redesign of the Rules screen, built in three slices: the other person's
accounts named by key, the screen in three tabs with a rule read and edited beside the list,
and links from a rule into Transactions with an address that says where you are. The mock-ups
are on the household's design canvas (page "Rules: B in detail"); this spec stands without
them.

## Why

The Rules screen is one long numbered list with ▲ and ▼ on every rule. It reads badly on a
laptop and worse as the rules grow: the shared ruleset has about 54 rules for shops and
payees, and more are coming. But the household's rules are of three kinds, and each is read
differently:

- **Between us**: a handful of rules about money between the household's own lenses (a
  contribution, loans between the shared accounts and one person). Their order matters, and
  they are complicated: the contribution rule is money in, from four private accounts, with
  one of several phrases in the description.
- **Common**: one rule per shop or payee, one category each. Each is meant to take
  transactions no other rule matches, so their order should not matter. When two do match the
  same transaction, the household wants to be told.
- **Date ranges**: the trips, made with "A rule for these dates" on Transactions. They take
  over Day to day and Uncategorised on their days, all into one category for now.

Neither Between us nor Date ranges rules move after they are made. ▲ and ▼ are wrong with a
mouse or trackpad, and nothing here needs them.

A rule that names the other person's private accounts shows their full IBANs, because the
browser receives only the person's own account numbers. The household wants them named by
key, as the person's own are.

## Goals

- A rule is found, read and checked at a glance, the complicated ones included.
- The order the rules are checked in is plain from the screen.
- Two common rules that match the same transaction are flagged, on the screen and before a
  rule that would cause it is saved.
- A rule is read and edited in one place: a panel beside the list on a laptop, a sheet on a
  phone, the same rows in both modes.
- From a rule, its transactions in Transactions, in one step; from a transaction, its rule.
- Every account of the household reads by its key, under its owners, never as an IBAN.

## Non-goals

- Changing how categorising works. It stays one ordered list, first match wins; the tabs are
  a way of reading and keeping that list.
- A filter on Transactions for "matched by a rule" (as opposed to "categorised by it").
- Dragging, anywhere.
- Overlaps among Between us or Date ranges rules.

## Anti-goals

- Search text, amounts or anything else typed in the address. Browser history is kept on the
  device and synced by some browsers to their maker's servers; that would put bank data on the
  device and outside the EU (app.md: nothing but the theme and the lens reaches the device's
  storage).
- A Back button that steps through tabs, filters or sorts. Back goes back a page, or closes
  what is open.
- A change to the rules file's format, or a server that runs rules.

## Approaches

**Where the tabs live.**

- **A, chosen: worked out from each rule, one list as now.** A rule's tab follows from its
  conditions, and the app keeps the stored list in the tabs' order. Nothing changes on the
  server, in the file, in categorising, or in the inbox's "Always", whose rules land in Common
  by their shape.
- B: a section field on each rule. Explicit, but the server's checks and the stored files
  change, and the field can disagree with what the rule does.
- C: three lists in the file. The clearest file, but the largest change: the format, the
  checks, categorising, the inbox, the dated rule from Transactions, and moving the production
  files.

**What the address holds.**

- **A, chosen (a call made, below): places and rule ids only.** The screen, the tab, the open
  rule, and the rule filter on Transactions. The rest stays in the page's memory, as
  Transactions' view does today.
- B: every filter, sort and search in the address. Linkable to the last detail, but typed
  text and amounts reach the browser's history and its sync.

## Decided by the household

- **Variant B**: one tab at a time, the chosen rule beside the list on a laptop and in a sheet
  on a phone. A single page of three sections was too long a scroll at 54 and growing.
- **The tabs are Between us, Common and Date ranges**, in the order the rules are checked,
  with chevrons between them and one line under them about the open tab's place.
- **A Date range is any rule with a from or a to date.** A Common or Between us rule never has
  one.
- **Between us and Date ranges rules do not move once made.** Common rules are meant never to
  overlap, and an overlap is shown.
- **No exceptions in Common.** None of the household's Common rules overlaps on purpose, and
  an overlap is put right by making a rule more specific. Exceptions, a specific rule placed
  before a general one, are made in Between us, whose order is the household's.
- **Read and edit in one place**: the panel on a laptop, the sheet on a phone.
- **Deep links between Rules and Transactions.** Back must not step through filter or sort
  changes.
- **The other person's accounts are named by key**, as the person's own are.
- **The order of building**: the accounts first, then the screen, then the links, all three
  before "Between own accounts", which may be built weeks later or not at all.

## Slice 1: every household account by its key

- **The server sends the other accounts.** `GET /api/data` gains `otherAccounts`: for each
  configured account outside the person's lenses whose owners each share an owner set with the
  person, its key, its owners and its IBAN, compact (`plainIban`). An account with no IBAN is
  left out: nothing can name it. In a household of two this is the other person's private
  accounts. A person who shares no set with anyone receives none. The client checks its shape
  on arrival, as it does `accountNumbers`.
- **Nothing new is revealed but the key and the owners.** The IBAN already reaches the person,
  on every transaction to or from that account and in any rule that names it.
- **One lookup names any household number**: the person's own accounts by `accountNumbers`
  and the lenses' members, the others by `otherAccounts`. It answers a key and its owners, or
  nothing for anyone else's number. It is not "between own accounts", which stays the set's own
  accounts only ([its spec](2026-12-14-between-own-accounts.md)).
- **A rule's words** name a household number by its key, grouped under its owners: one owner
  by their name, as the bar shows it, and the set of the whole household as "Ours". For
  example `counterparty account Mila bnka-mila, bnkb-mila; Tom bnka-tom, bnkb-tom`. A number of
  anyone else's is shown as stored.
- **The editor's counterparty account field** takes any household account by its key and
  shows it by its key again. Slice 2 replaces the field with ticks.
- **Transactions** name the other person's account as they name the person's own: in a row,
  the key, with its owners in the sheet's flow; the search finds it by its key.

## Slice 2: the Rules screen in three tabs

### Tabs and order

- **A rule's tab is worked out from it**, by one pure function: a `date_from` or `date_to`
  makes it a Date range; otherwise a counterparty account that is a household account (the
  lookup of slice 1) makes it Between us; otherwise it is Common.
- **The stored list is kept in the tabs' bands**: Date ranges first, where a rule has to be to
  take over from the rules after it, then Between us, then Common. Within a band the stored
  order stands. Every save writes the list in band order, so the first save after this ships
  sorts an older list; its preview shows anything that moves, as for any change.
- **Where a new rule goes**: a Date range first of all, as the dated rule from Transactions
  does today; a Between us rule at the end of its band; a Common rule at the end of the list,
  as "Always" does. A rule whose edit changes its tab moves to where a new one of that tab
  would go.
- **The tabs**: three keys, each with its count, the open one pressed, `›` between them
  (hidden from screen readers), in a group labelled as the order they are checked in. The
  line under them:
  - Between us: "Checked first, in this order. Then Common, then Date ranges."
  - Common: "Checked after Between us. Each should take transactions no other rule here
    matches."
  - Date ranges: "Checked last. On their days, each takes over the categories it names, or
    everything when it names none."
- **Between us is the only tab with an order of its own**, set by a "Checked" select in the
  edit: first, second, … of n. It replaces ▲ and ▼; no rule is dragged.

### Overlaps

- **Two Common rules overlap** when a transaction of the lens matches both, every condition
  holding. Counted over every transaction of the lens, those set by hand included: the
  overlap is in the rules. There is no way to accept one; it is put right by narrowing a
  rule, for a counterparty by a regular expression that leaves the other's out.
- **Worked out in `shared`**, over compiled rules, once per change of the store, next to the
  rules' counts. Compiling a rule once per transaction, as `ruleMatches` does, is too slow
  for 54 rules over several years.
- **Shown with the signal dot**: in the menu, "Rules ● n", n the overlapping pairs in the
  lens; on the Common tab; on both rules' rows, "Also matched by Lunch and coffee: 12"; and in
  the panel, with which one comes first and keeps them, "Show the 12" (a list in the panel)
  and "Open Lunch and coffee".
- **Before saving**: the edit's preview says when the rule as it stands would share
  transactions with another Common rule, which one keeps them, and that saved as it is both
  show as needing a hand. Saving is not refused.
- **A rule that takes none** because an earlier rule catches all it matches keeps today's
  line in Between us and Date ranges. In Common, the overlap says it.

### The lists

- **Between us**: in stored order, numbered. Each rule over two lines: its name, then its
  words; its category; how many it takes.
- **Common**: one search field, over a rule's name, its words and its category's name, and a
  sort: by category (the default), by counterparty, by how many it takes. Columns: category,
  when (its words), takes; an overlap is a second line in the row.
- **Date ranges**: newest first. Name, dates, any other condition in words, category,
  takes.
- **On a phone**, each is a list of two-line rows, and tapping one opens its sheet.
- **The "By category" view, ▲ and ▼, and the move's preview under a rule are gone.** Common,
  sorted by category, reads as the old view did.

### Reading a rule

- **On a laptop**, the chosen rule is in a panel beside the list, the row ringed. When the
  address names none, the first rule of the tab is chosen. **On a phone**, the same content is
  a sheet.
- **From top to bottom**: the tab, and for Between us "checked second of three"; the rule's
  name, or its category's when it has none; Edit, where Cancel and Save will be. Then its
  conditions, a label and a value each, in the editor's order, household accounts under their
  owners; its category. Then "Takes n · n set by hand instead", any overlap or "takes none"
  line, "The latest it takes" (the four newest: date, counterparty, amount, money in in its
  colour), and, from slice 3, "Show all n in Transactions".

### Editing a rule

- **Edit turns the same panel or sheet into the editor.** Each condition becomes its field,
  in the same place; the latest it takes becomes "What changes", the preview the editor has
  today. Cancel and Save sit where Edit was. "Delete this rule" is the last thing in the edit,
  and leads to the delete preview the editor has today.
- **The fields**: Name, always. Then only the conditions the rule has, and "Add a condition",
  offering the rest: counterparty contains or matches, description contains or matches, money
  in or out, counterparty account, which of the lens's accounts, amount, dates, and, once
  dated, the categories it takes over. A field left empty is no condition. "More" is gone.
- **Counterparty account** is ticks, every household account the browser knows grouped under
  its owners as in the words, then a field for other account numbers.
- **Phrases** are a text area that grows, phrases separated by `|` as today, with its
  Regular expression tick.
- **Category** is the grouped select of today. **Checked** is there for Between us only.
- **While a rule is edited the list and the tabs rest**: dimmed and inert. Escape is Cancel.
  So is Back: the edit is a layer, as a sheet is.
- **Add a rule** opens the editor for a rule shaped for the open tab: Between us, the
  counterparty account ticks and the category; Common, counterparty contains and the category;
  Date ranges, the name, from and to, the categories it takes over (Day to day and
  Uncategorised ticked, as today) and the category. The header says which tab it will go in,
  and follows the fields as they change.
- **Kept from today's editor**: the other person's newer version and "Apply again", each
  field's problem after a first Save, the rule this editor cannot show (phrases and a regular
  expression on one text), which can still be deleted.

## Slice 3: from a rule into Transactions, and the address

- **A rule filter on Transactions**: keeps the rows a rule categorised, shown as a chip
  "Rule: <name, or its category>", cleared in one tap. It is not offered in the filter panel:
  it arrives by a link. It is kept with the rest of the view in the page's memory, and dropped
  when the rule is no longer in the lens.
- **"Show all n in Transactions"** opens Transactions on that rule: every account of the lens,
  no other filter, the rule's chip, so the count is the panel's n. The view kept from before is
  replaced.
- **A transaction's sheet** links to its rule's place on the Rules screen, its tab open and
  the rule chosen, or its sheet open on a phone.
- **The addresses**: `/rules/between-us`, `/rules/common`, `/rules/date-ranges`, each with
  `/<rule id>` for the chosen or open rule; `/rules` alone opens Common. `/transactions?rule=<rule
id>`. Nothing else: no search, amounts, dates, accounts or categories. The router reads the
  first part of the path as the screen; the server already answers any path without an
  extension with the page.
- **History**: a move to another screen, by the menu or a link, is a new entry. A sheet or an
  edit is a layer: Back closes it. Everything else replaces the current entry: a tab, the rule
  chosen on a laptop, the rule chip cleared. On a phone the open rule's sheet is a layer whose
  entry names the rule, so Back returns to the tab's own address.
- **A rule of another lens**: an address that names a rule in another of the person's lenses
  shows that lens. A rule in none opens the tab with nothing named.
- **`/rules#<rule id>`** is no longer made. Arriving at one still opens that rule.

## Calls made, for the household to check

- **The address holds places and rule ids only** (Approaches).
- **Overlaps count transactions set by hand too**, and the menu counts overlapping pairs.
- **Common is the tab `/rules` opens on**, and on a laptop the first rule of a tab is chosen
  when none is named.
- **Arriving at Transactions from a rule replaces the kept view** with every account and that
  one chip.
- **The band order is put right by the next save**, with its preview, not by a step of its
  own. Until then the tabs show the rules as stored.
- **Owners are named by first name, and the whole household as "Ours"**, the same for both
  readers, rather than "Mine".
- **A new Date range goes first**, as today's dated rule does. Where two Date ranges share
  days, which one keeps a transaction follows from categorising as it is: a newer trip that
  takes over Day to day and Uncategorised does not take what an older trip has already given
  its own category. With one category for every trip the category is the same either way;
  only whose count it is in differs.
- **The fixtures follow the household's shape.** The two synthetic shop rules that carry a
  date ("Going out, from 2024", "Restaurants and takeaway, from 2023") lose their dates and
  their take-over, so they read as Common, and the fixtures keep a trip or two as Date
  ranges.
- **The line "n transactions are uncategorised" stays** at the end of the screen.

## Left to the builder

- The names of modules and types, and how the panel and the sheet share their parts.
- The width at which the panel becomes a sheet: the one Transactions uses for rows.
- Whether the fixtures gain private accounts for Tom, so the dev server shows slice 1 from
  both sides. The server's tests need their own world for it either way.
- The exact words not given here, in the voice of `copy.ts`.

## Building it before "Between own accounts"

[That spec](2026-12-14-between-own-accounts.md) and its plan landed on `main` the same day,
on purpose unbuilt: it may be built weeks from now, or not at all. These three slices come
first and are built on categorising as it is today. If that slice is built later, it adapts
to the tabs: it changes what categorising returns (`own` or a category) and touches
`stats.ts`, the Rules screen, `query.ts` and the Transactions screen, as slices 2 and 3 do.
Its transactions between own accounts would then be left out of overlaps, since no rule sees
them, and its "takes none" line would join the panel's. Its doc line "Another person's
private account numbers still never reach them" is changed by slice 1.

## When it ships

Each slice updates `docs/app.md` before it is called done:

- Slice 1: the person's data (`otherAccounts`), the cut ("nothing outside a person's sets")
  with its one exception, the line in Between own accounts, `counterparty_accounts`, and the
  Transactions screen.
- Slice 2: "Rules are an ordered list" (the bands, the order Between us keeps, exceptions
  made there and not in Common), the Rules screen, "Moving is with ▲ and ▼", and anything visual in `visual-design.md` (the panel
  beside a list, the tabs).
- Slice 3: the router, the history and Back, the Transactions screen's rule filter.

## What moved in slice 1

- **The words.** One owner reads as their name with a possessive, and several as "our":
  `counterparty account Mila's bnka-mila or bnkb-mila or Tom's bnka-tom`. The spec's
  `Mila bnka-mila, bnkb-mila; Tom …` would clash with the "; " that already joins a rule's
  conditions.
- **`otherAccounts` is narrowed to numbers the person already sees.** These are the numbers on a
  transaction in their lenses or in a rule of their sets. As first written, the rule sent every
  account of anyone sharing a set with them, which revealed accounts and IBANs the person had
  never seen. That broke the spec's own "nothing new but the key and the owners". The
  consequence: an account that has never paid into a shared one is named by its number until it
  does. Slice 2's ticks offer only the accounts the browser knows, and so does the editor's
  field: a key it does not know is kept as typed and matches nothing.
- **Not changed, left as found:** a rule's `counterparty_accounts` match the number exactly as
  the bank wrote it. So a number typed with spaces, or in another case than the bank's, matches
  nothing, as before this slice. Typing a key stores the compact number.

## What moved in slices 2 and 3

- **"Put in order", a step of its own.** The household asked for it while slice 2 was built,
  and it reverses this spec's "put right by the next save, not by a step of its own": with
  about twenty trips stored far below Common, the first unrelated save, an "Always" in the inbox
  say, would have listed every trip's moves as its own. Any save still writes the bands. A list
  not in band order has one line above the tabs, "These rules are stored in an older order,
  not the order the tabs describe.", with a key "Put in order". The line has no signal dot,
  since it is a one-time step and not something that keeps needing a hand, and it rests with
  the tabs while a rule is edited, so it is hidden then. The key opens a sheet that says the
  order as the tabs do: "Between us is checked first, then Common, then Date ranges, which take
  over on their days. Each rule keeps its place within its tab." Then, for each tab with rules
  that move, Between us first, "n Between us rules are now checked before Common:" or "n Date
  ranges now take over on their days:", over the rules' titles one a line, since a name can
  hold a comma; then what changes, as an edit shows it. It saves only on its own "Put in
  order", and the screen then says "Rules put in order: n moved." and how many transactions
  changed category.
- **On an older list, every preview says the save puts it in order too.** The editor's, its
  deletion's, the dated rule's and the inbox's add one line under their moves: "Saving also
  puts the rules in the order the tabs describe, which moves these. “Put in order” on Rules does
  only that, on its own." The inbox says it in place of its sentence about a takes-over rule
  above. A preview with no moves leaves it out, as there is nothing for it to explain. Without
  it, the reordering's moves read as the change's own.
- **A Between us rule in the fixtures**, "Into the joint account from our own": they had none,
  so the tab was empty. "Between the two of us" stays in Common, because it matches on phrases,
  not on an account.
- **The phone sheet's address is made differently from the plan.** The plan gave
  `useBackCloses` a `url` for the layer's entry, and `Sheet` a `url` to pass on. As built, a tap
  replaces the entry the screen is at with the rule's address, and the sheet's layer is pushed
  over it at that address. Closing the sheet, by Back or otherwise, writes the tab's address on
  the entry under it, guarded by `afterSheet`, so a jump further back leaves the entry it
  reaches as it was. After "Open <other>" the entry under the sheet still names the first rule,
  so `afterSheet` counts every rule the sheet has shown. Known consequences: a reload with a
  sheet open reopens it once on Back, and a jump from the history menu onto an older entry
  naming a rule opens its sheet with no entry of its own, so the next Back leaves Rules.
- **Phone sheets rise from the bottom, app-wide.** `Sheet.module.css` sets the top margin,
  which the reset had made 0, so a sheet shorter than the screen no longer hangs from the top.
- **A press on the backdrop does nothing while a rule is edited, and on "Put in order"**, so a
  missed tap costs nothing. Escape, Back and Cancel still close them.
- **"Show all n in Transactions" is left out when a rule takes none.**
- **Arriving from a rule shows an "Any account" chip beside the rule's** when the lens has a
  default account: every account is shown, where the screen would otherwise open on that one,
  and the chip says so. The spec said "no other filter".
- **A rule the other person moves to another tab stays read where it is**, its own tab above
  its title. The screen follows only its own saves.
- **An unknown path is rewritten to `/inbox`**, the place it reads as.
- **Checked sends a place only when it was changed**, so an edit that leaves it alone keeps the
  rule where it is, after the other person's saves too.
- **Escape cancels an edit on a laptop only while focus is in the panel**, so an Escape
  elsewhere on the page leaves the edit alone.
- **The transaction sheet names a rule by its title**, "By Groceries: counterparty contains …"
  and "Without it: Groceries, by Groceries", never by its place in the stored list. The screen
  numbers only Between us, and putting an older list in order shifts every place.
- **A new rule's header says why it goes in Common**: shaped for Between us, "Goes in Common
  until a household account is ticked"; for Date ranges, "Goes in Common until it has a date",
  and "Goes in Date ranges" once it has one.
- **An overlap names an unnamed rule by its category and its first phrase**, "Groceries (albert
  heijn)": every "Always" rule is unnamed, and two of one category read alike. Elsewhere its
  title is its category's.
- **"Always" says its rule goes at the end of Common**, in the inbox's help and the docs, where
  they said the end of the rules.
