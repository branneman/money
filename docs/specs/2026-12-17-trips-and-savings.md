# Trips, and moved to savings

The next slice of 5d (looking back): trips as a document of their own, with a screen that totals each trip and each year (E5), and what each lens moved to savings, in Totals (D11). Decided with the user on 2026-12-17.

## Why

- **Trips.** "What did our last few summer holidays cost, each in total" is how a household budgets the next one ([user-stories.md](../user-stories.md), the table of decisions, and E5). Today a trip is a rule limited to the trip's dates, in Rules' Date ranges. It takes the groceries, the eating out and the transport of those days, but never the holiday home paid months before, which is usually the largest cost. So a trip's total is too low, and nothing lists the trips or adds them up.
- **Moved to savings.** In each lens, per month and per year: how much went into savings, how much came back out, and the difference (D11). It was decided in [app.md](../app.md) (Between own accounts) and not built.

## Goals

- A trip is something in the household's life, kept in one place: the Trips screen. Its dates, its category, what it takes over on its days, and the payments added to it by hand are edited there, and nowhere else.
- A trip's total includes what was paid for it outside its dates, such as the booking.
- Every payment shows the trip it belongs to, wherever it is shown with its category.
- Several trip-like categories work from the start, for example Summer holidays, Wintersport and Short breaks. Every figure holds however many there are.
- Each lens shows what it moved to savings and back, per month and over the year, each figure opening onto its transfers.

## Non-goals

- **A budget for a trip, and trips planned ahead.** Those come with 5e (pots, goals, the twelve months ahead). The trip document is shaped so that they can join it, but nothing of them is built.
- **Notes on a trip.** E6 comes later.
- **Trips across the household.** A trip belongs to one owner set, as a rule does. A trip paid partly from a private account and partly from the joint one is two trips, one per set; across the household waits on F2.
- **Money from another lens straight into this lens's savings.** It is "In from our other lenses", under Between us, and not moved to savings. Moved to savings counts transfers between own accounts only, as decided.
- **A database.** See Storage.

## Anti-goals

- Two places to edit a trip's dates.
- A total on Trips that cannot be reconciled with Totals.
- A trip that silently stops counting a payment that is shown as added to it.

## Approaches

Decided with the user.

- **A. A trip in the ruleset**, as a dated rule marked as a trip, holding its added payments. It reuses the ruleset's versions, previews and conflicts, and needs no move of production data. Turned down: a trip will gain what no rule should hold (a budget, a planned date in the future, a pot), the ruleset's format would carry fields meaningless to every other rule, and every listing of rules would have to keep stepping around trips.
- **B. Trips as a document of their own (chosen).** One document per owner set, read by categorising through one pure function that turns each trip into rules placed first. One engine still decides every category. The costs, accepted: the date ranges in production move into trips once, and a second document names categories, so it follows deleted and merged categories by the same function the rules do.
- **C. A second date range on the trip rule, for bookings.** Turned down: harder to explain, and it catches the wrong payments when two trips' booking windows overlap.

## The trip

```json
{
  "version": 4,
  "trips": [
    {
      "id": "t-2b8w1c4d",
      "name": "Spain, summer 2019",
      "from": "2019-07-20",
      "to": "2019-08-02",
      "category": "c-4h6t0p8s",
      "takes_from": ["c-7f3k2q9m", "c-1e5r8y3w", "uncategorised"],
      "payments": [{ "account": "bnka-joint", "source": "api", "id": "20190302-00004411" }]
    }
  ]
}
```

- **Per owner set**, `trips/<set>.json` in `APP_DATA_DIR`, at most 1,000 trips. A missing file is the empty document at version 0, as for every document.
- **`id`** is `t-` and 8 to 16 lower-case letters and digits.
- **`name`** is required: 1 to 100 characters, on one line, not blank.
- **`from` and `to`** are both required dates, `from` not after `to`, inclusive.
- **`category`** is a category's id. **`takes_from`** is a list of category ids and `"uncategorised"`, as a rule's is, always present, and may be empty: then the trip takes only what is added to it.
- **`payments`** is a list of transaction identities, at most 500, each at most once in the whole document: a payment belongs to at most one trip.
- **No two trips of a set overlap** in their dates, so a day belongs to at most one trip and every payment of a trip is explained by one trip alone. A trip that ends on the 14th and one that starts on the 14th overlap.
- **The order is by `from`, newest first**, and the store writes it in that order. Order never changes a category, since trips do not overlap.
- **Shape is checked on every read and save**, as for every document. Against the configuration, only what a save adds or changes: a payment added must be a transaction of the set's accounts. Against the categories, on every save: `category` and every entry of `takes_from` must be an id in the categories, deleted and merged ones included. What was valid when saved stays saved, and stays inert while it no longer fits.

### Saving

- **A save is a change**, as an override's is: `{"version": 4, "put": [trip, …], "remove": ["t-…", …]}`, an empty change refused. A put replaces the trip with that id, or adds it. A remove of an id that is not there is refused.
- **The document after the change is validated whole**, so a put that makes two trips overlap, or adds a payment that is in another trip, is refused (`400` with the problems).
- **When the version is stale** the client applies its change again on top of the newer document, unless the other person's save changed one of the same trips in between; then it shows the other person's version of that trip, in the words the rules use, with "Apply again". The server answers as for any document.
- **The server sets the version.** Trips carry no `by` and `at`: like a rule, a trip is the household's.

## Categorising with trips

The formula in [app.md](../app.md) gains a step, and keeps one engine:

```text
category = nothing, if the transaction is between own accounts
           otherwise the override for the transaction, if there is one
           otherwise the category of the trip it is added to, if it is
           otherwise the category of the trip whose days it falls in,
             if the rules would give it one of the trip's takes_from
           otherwise the category of the first rule that matches it
           otherwise "uncategorised"
```

- **One pure function turns a set's trips into rules** placed before the ruleset: first the added payments of every trip (each matching its identities only), then each trip's days (its dates and its `takes_from`). Every caller of categorising gets its rules through that function, so the inbox, the previews, "Always", Totals and every count see trips the same way. Nothing else in the code knows that a trip is turned into rules.
- **The why names the trip**: "Added to trip Spain, summer 2019", or "By trip Spain, summer 2019: from 20 Jul to 2 Aug 2019, taking over Groceries, Eating out, Transport and uncategorised". A transaction is in a trip exactly when its why names the trip.
- **An override still beats everything.** A payment added to a trip whose category is set by hand stays in the trip's list but is not in the trip. Trips and the payment's sheet say so: "Added to Spain, summer 2019, but its category is set by hand, so the trip does not count it", with "Remove the hand-set category". Adding to a trip never removes a hand-set category by itself, since that would be two documents saved by one action.
- **Deleted and merged categories** are followed by the same function as for rules: a trip whose category is deleted takes nothing, as a rule whose category is deleted is skipped; a merged one gives the category it was merged into. A category's delete and merge previews include what trips change, since they are categorising before and after.
- **A trip's `takes_from`** reads what the ruleset's Between us and Common rules would give, merges followed, as a dated rule's does now. It never reads a stored rule with a date: those come after the trips (below), and a trip over the same days as one still takes its own. So a trip saved over the days of a date range not yet moved takes what it would take alone, and the date range takes only what the trip leaves. This is a rule of categorising, not a check across documents, which the server could not make in one save.
- **The why of a trip's days carries the category the rules would have given**, found in the same pass, so the trip's panel can say what it took from each category without categorising twice.

## Date ranges become trips

- **The Rules screen loses its Date ranges tab once a set has no rule with a date.** Rules then has two tabs, Between us › Common, and under them one line: "Trips are checked before these: see Trips." While a set still has rules with dates, the tab stays, with what it has today except adding: such a rule can be read, edited (its dates kept) and deleted, so a date range the move refuses is never stranded. The band code keeps the Date ranges band for them, first in the stored list; a later slice removes the band, the tab and the date conditions once production holds no rule with a date, which the user confirms.
- **A save may not add a rule with a date**, nor change a rule without one into one with one. A rule with a date that is already stored stays valid on read and keeps categorising as it does today, after the trips and before the other rules, so nothing in production changes category on the day this ships.
- **While a set has rules with dates**, Rules shows one line above the tabs: "3 date ranges are not trips yet." with **Move them to Trips**. It opens a sheet listing them by name and dates, then what changes, as every preview does, and saves on its own button. The move:
  - makes a trip of each: the rule's name, or its category's name when it has none; its dates; its category; its `takes_from`, or, for a rule without one, which takes everything on its days, every category id in the categories and `"uncategorised"`, so the trip takes what the rule took, and the sheet says "takes everything on its days"; no payments. Any other condition of the rule is listed in the sheet as "not kept", so a date range with a counterparty condition is seen to widen before it is moved;
  - gives the trip the id `t-` and the rule's id without its `r-`, so a move repeated after a failure finds the trips it already made, and leaves them as they are now, never putting them again over what was edited since;
  - saves the trips first, then the ruleset without the moved rules. If the second save fails, the trips are there, the rules too, the line stays, and the next move only removes the rules. Since trips come first, a rule left behind takes nothing a trip took.
  - refuses, naming them with the reason, date ranges that overlap each other or a trip, and a date range with only a from date or only a to date ("has no end date" or "has no start date"), and moves the rest. A refused one is fixed or deleted in the Date ranges tab, which stays while it does.
- **The `name` field of a rule** stays, and is no longer described as a trip's name.

## The Trips screen

At `/trips`, in the menu after Income. It shows the lens.

```text
Trips

Trips cost €21,340 over 8 years, €2,667 a year on average.

[ All trips ▾ ]                                   [ Add a trip ]

2026                                                     €3,120
  Sweden, summer 2026          18 Jul – 1 Aug      €3,120  ›
  €140 in Holidays outside any trip in 2026

2025                                                     €4,870
  A week away, October 2025    11 – 18 Oct           €610  ›
  Britain, summer 2025         12 – 26 Jul         €3,650  ›
  A week away, May 2025        17 – 24 May           €610  ›
...
```

- **The first line** is the total over every year with a trip, and the average per year over the years from the first trip's to this year's, years without a trip counted as nothing.
- **A select above the list**, "All trips", then each category that has a trip of the lens, by name. Choosing one shows only its trips, and the line and the year totals follow it. It is kept in the page's memory per lens, as Totals' span is, and is "All trips" whenever the screen opens afresh.
- **Years newest first**, each with its total; a trip is counted whole in the year of its `from`, its booking of the autumn before included. A year with no trip but with spending in the trip categories shown has a row too, holding only the line below. Trips within a year newest first. Each row: the name, the dates, the total. A trip's total is what its transactions came to as spending: money out less money in, as Totals counts a category. A total in another currency is left out, as Totals leaves it, and the trip says how many it left out.
- **Outside any trip.** For each year, the transactions of the trip categories shown (the chosen one, or every category with a trip) that are in no trip, as one line under the year's trips: "€140 in Holidays outside any trip in 2026", or "in trip categories" for several. Nothing when there are none. So the year's trips and that line add up to what Totals shows for those categories in that calendar year, except where a trip holds a payment of another year, such as a January ski trip booked in October or a trip over New Year: Trips counts it in the trip's year, and Totals in its own month. The line under the list says so whenever a trip shown holds such a payment: "A trip is counted in the year it starts. Totals counts each payment in its own month."
- **Trips counts everything**, one-offs included: it is about what a trip cost, and has no one-offs switch. The reconciliation above is with Totals' switch off.
- **A trip opens**: on a laptop in a panel beside the list, as Rules does; on a phone in a sheet. From the top: the name; its dates; Edit; its category; "Takes over Groceries, Eating out, Transport and uncategorised on its days"; the total, then the same total per category it came from (what the trip took from each, and "Added by hand"); its added payments, each with "Remove from trip", and any of them whose category is set by hand, said as above; "Show all n in Transactions"; and Delete, which leads to what changes.
- **Add a trip and Edit** use one editor, in the panel or the sheet as Rules' editor does: the name; from and to; the category, every category of the spending groups; the categories it takes over, the day-to-day group and uncategorised ticked for a new trip, as the dated rule from Transactions ticks them now; and "What changes", every transaction whose category would change, as every preview. A new trip's category starts at the category of the newest trip of the lens, so a household with one holiday category never picks it. An overlap is said at the dates' fields before Save. A trip is never created from an empty list of transactions without its dates: dates are required.
- **Escape and Back cancel an edit**, as in Rules.
- **The address** names the trip: `/trips/<trip id>`. A trip of another of the person's lenses shows that lens; one in none opens the screen with nothing chosen.
- **Empty**: "No trips yet. A trip groups what a holiday cost, from the booking to the last ice cream." over Add a trip.

## Trips elsewhere

- **Transactions.** A row in a trip reads its category and then the trip's name, "Holidays · Spain, summer 2019", in the same muted ink as "by rule". The sheet gains **Trip**, between One-off and the category: in a trip, its name, as a link to it, and for an added payment "Remove from trip"; in none, "Add to trip…", a select of the lens's trips, newest first, the trips whose days hold the payment's date first. A transfer between own accounts offers no trip. The bar gains **Add to trip… (n)**, the same select, and **Remove from trip (n)**, each resting when its n is 0; what is between own accounts, or already in that trip, is left out of n. A filter, set by a link and shown as a chip as the rule filter is: `/transactions?trip=<trip id>` shows that trip's transactions, every account of the lens, under the chip "Trip: <name>". The bar's dated rule, offered when dates are filtered, becomes **Make a trip of these dates**: the editor of Trips, with the filtered dates, opened over Transactions.
- **Totals.** Unchanged in what it counts: a trip's transactions are in its category. A cell opened in Transactions shows each row's trip as above.
- **The inbox.** A card's suggestion and "Always" see trips as categorising does; nothing else changes.
- **The menu and its counts.** Unchanged.

## Moved to savings

- **The configuration marks savings accounts**: `"savings": true` on an account, optional, `false` when left out, checked like the other flags. Documented in [sync.md](../sync.md). The user sets it on the production savings accounts; the fixtures set it on theirs.
- **`GET /api/data`** says, for each account of a lens, whether it is a savings account.
- **A payment added to a trip is checked against the configuration**, as an override is: its account is one of the set's. The server never reads the archive on a save.
- **What is counted.** A transfer between own accounts (built in) of the lens, where one side is a savings account and the other is not. It is counted once, from the side that is not the savings account, since a savings account the API cannot reach may have no side of its own in the archive. Money out of the non-savings side is **into savings**; money in is **out of savings**. A row on a savings account whose counterparty is a non-savings account of the same owners is not counted, since its other side counts it; when that other side is not in the archive, the transfer is missed, which cannot happen for an account that is fetched or imported. A transfer between two savings accounts is not counted. Interest is income, and not moved. A transaction in another currency is left out, as Totals leaves it out.
- **In Totals**, in both views, only when the lens has a savings account: after Between us and before Uncategorised, a heading **Savings** with three lines: **Into savings** and **Out of savings**, each shown positive, and **Moved to savings**, the first less the second, signed. The Average and Total columns hold them as for the other lines. They are not in Spending and not in Kept: Kept is what was not spent, and moved to savings is where part of it went. The note under the table gains one sentence when the lines show: "Moved to savings is part of Kept, or more than it when savings are drawn down." No colour, as everywhere.
- **Every cell opens** onto its transfers in Transactions, as a category's cell does: a filter **Savings**, "Into savings" or "Out of savings", set only by such a link, shown as a chip and cleared in one tap, with the months of the cell. "Moved to savings" opens both.
- **One-offs**: the switch on Totals leaves a marked transfer out of these lines too, as it leaves it out of every number. A transfer between own accounts cannot be marked today, so it changes nothing yet, and the rule is said once, here, so that it holds when it can.

## Storage

The documents stay JSON, one per kind and owner set, as [app.md](../app.md) describes. A trip document is the first document that names transactions and categories at once, and the move of date ranges is the first action that saves two documents. It is done in an order that is safe to repeat, so it does not need a transaction. [app.md](../app.md) already says what would change this to SQLite (`node:sqlite`, no dependency): a model that turns out relational, or a change that must save several things together. This slice adds the measure, in [architecture.md](../architecture.md): the first action people take often that must save two documents together, or a check across documents that a single save cannot make, is the point to move.

## Fixtures

- **Trips** in `fixtures/app-data/trips/mila+tom.json`: all eight summer holidays the generator makes, 2019 to 2026, each with its booking, paid 140 days before, added by hand, in Holidays; and the two weeks away of 2025 in a new category **Short breaks**, in the irregular group, so the select has two categories. The four date ranges in `rules/mila+tom.json` are removed from it, since they are trips now. The Holiday homes rule stays, so that a booking not added to a trip is still in Holidays and is counted on Trips as outside any trip. One booking is left out of its trip on purpose, for that line.
- **One ruleset keeps a date range**, `rules/mila.json` (a made-up week Mila spent away alone, with no counterparty condition), so that the line "1 date range is not a trip yet" and the move can be seen in development and tested.
- **Savings**: `"savings": true` on the four savings accounts in `fixtures/world.ts`, so Mila's lens shows the sweeps into her savings and the draws from it, and Ours the draws from the joint savings before each joint one-off.
- **Tests over the fixtures**, as for the charts: every trip's booking resolves to a transaction of the set; no two trips overlap; each summer trip's total is more than its booking; the outside-any-trip line is not empty in the year of the booking left out; Mila's lens has months with money into and out of savings; and no fixture trip's name or category names a bank.

## Tests that matter most

- **Categorising**: a payment added to a trip takes the trip's category over any rule; an override beats a trip; a trip's days take only its `takes_from`; a deleted category makes the trip take nothing; a merged one follows; trips and a stored date range together give what the trips alone give for every day a trip holds.
- **Validation**: overlap refused, including touching ends; a payment in two trips refused; a payment of another set refused on add and inert when it leaves; `from` after `to` refused; names, ids and limits.
- **The move**: ids carried; a repeat after a half-done move only removes rules and leaves the trips it made as they are; overlapping and open-ended date ranges named and left; a rule with another condition listed as not kept; a rule without `takes_from` takes the same transactions as a trip.
- **A trip over a date range not yet moved** takes what it takes alone; the date range takes only the rest.
- **Savings**: counted from the non-savings side only, once, whatever the archive holds of the savings side; between two savings accounts not counted; interest not counted; the sign of each line.
- **The screen**: the year totals, the outside-any-trip line, the New Year note, the select, the editor's overlap message, and the Transactions chip, row and bar.
- **The server**: the trips document's route, its `403`, `401`, `404`, `400`, `409` and `503` as for the others, and one log line per save, with no name.

## Left to the builder

- The exact copy beyond what is quoted here, in the app's voice ([visual-design.md](../visual-design.md)), in `client/src/copy.ts`.
- The layout of the Trips screen within the existing parts: the panel and the sheet of Rules, the select of Totals, the table's rows.
- How the client's store holds trips beside the rules, so long as categorising is computed once per change as now.

## Docs to change when it ships

[app.md](../app.md) (the documents, the formula, a rule's `name`, the trip, Rules, Transactions, Totals, the Trips screen, the routes), [sync.md](../sync.md) (`savings`), [architecture.md](../architecture.md) (status, build order, the measure for a database), [user-stories.md](../user-stories.md) (E5's proposal answered), [testing.md](../testing.md) and the README if the fixtures' story changes.

## What moved while building

The slice shipped as specified, apart from the following. Each is now written into [app.md](../app.md), [architecture.md](../architecture.md), [sync.md](../sync.md) or [user-stories.md](../user-stories.md).

- **Trips are a step inside categorising, not rules made from trips.** The spec has one pure function turn each trip into rules placed before the ruleset. The build put the step inside `assign` in `shared/src/categories/categorise.ts`, which reads the trips after the override and before the rules. The order is the same and one place decides it, but nothing is turned into a rule.
- **The server refuses a new or changed-to-dated rule from the start**, in the first task, while the client's bar still offered one until the Trips screen replaced it. The branch shipped whole, so no state between them was released. The Date ranges tab stays only while a set holds a stored dated rule, as specified.
- **The How filter in Transactions gained "By a trip"**, so a trip's rows can be found by how their category was set.
- **The inbox's suggestion counts a row set by a trip as set by a rule**, since a trip is the household's rule-like choice and not a hand-set category.
- **The client's function is `saveTrips`** (`POST /api/trips/:set`), not `postTrips`.
- **The fixtures' inbox counts changed** (570 to 311, and 473 to 214), with the trips and savings in the fixtures; the demo's counts follow ([demo.md](../demo.md)).
- **The move refuses a date range** when it overlaps another date range or a trip (both of an overlapping pair stay), or when it has no start or no end; the sheet says which and, for an overlap, with what.
- **Trips and the outside line follow Totals.** A payment added to a trip by hand is outside the trip and counted in the outside line, so a year's trips plus the outside line equal Totals' category; trip categories are read through merges, so a merged category is counted and offered once. The move's done message counts the transactions the sheet had said would move, and a repeat that only removes rules says so.
