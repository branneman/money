# What recurs

The last slice of 5d (looking back): what recurs in the household's history, found automatically and confirmed by hand, and from it the monthly amount to set aside for the costs that do not come every month (B3, and the first half of B1). Designed with the user on 2026-12-29, together with 5e (pots, goals and the twelve months ahead), so the two fit. 5e is a slice of its own, with its own spec; what was settled for it is at the end of this one. The screens are on the design canvas, a private page of the user's, not linked from this public repository (boards "5d · What recurs, laptop" and "on a phone"), approved by the user on 2026-12-29 in its "Does it come back?" version. Where this spec and the canvas differ, this spec holds.

## Why

The first decision the household waits on is "a monthly amount to set aside for irregular and yearly costs" ([user-stories.md](../user-stories.md), the table of decisions). Today those costs are spread over many categories, and not every payment in a category is yearly: the car insurance sits in a category with the fuel. The archive goes back to 2019, so the app can find what recurs instead of the household listing it from memory. They want to see which costs make up the amount, and they want to plan for costs they intend to change, such as an insurance paid monthly now that would be cheaper paid yearly.

In the user's words: "as long as we can easily see what yearly costs a pot is made up of, that's a critical insight."

## Goals

- The app finds the payments that recur in the lens's history: the same counterparty, at a steady rhythm, at a similar amount. Monthly, quarterly, half-yearly and yearly.
- Each one found is confirmed or turned down once, with one question: "Does it come back?"
- Everything confirmed is one list, **What recurs**, each cost with what it is based on, when it is next due, and what it comes to a year and a month.
- Each cost has a **Save for it** tick. The ticked costs make up the Irregular costs pot, and their total a month is the amount to set aside.
- A category whose costs come in lumps, such as Holidays or Home and garden, can be a cost on the list as a whole, based on its average year.
- A cost can be added by hand, and any cost can be given an amount and a rhythm of the household's own, from a month on: the insurance to be paid yearly from January.
- Every figure opens onto what it is made of (E3): a cost's years or payments, and each year onto its transactions.

## Non-goals

- **Pots, their balances, and the twelve months ahead.** That is 5e. This slice gives 5e the list a pot is made of and the amount a month; it shows no balance and no "will we have it then".
- **The yearly review of what recurs (B4)**: marking optional costs to reconsider. The list here is what B4 will read; the marks are not built.
- **Matching a payment to a planned cost in the current period (A5).** That is daily use, 5f.
- **Weekly rhythms.** A weekly payment is day-to-day spending, budgeted in 5f, not saved for.
- **Across the household.** The list belongs to one owner set, as the rules do.
- **Joining the payments of a switched cost to it.** A cost given its own amount and rhythm keeps them until it is edited (see The cost).

## Anti-goals

- A payment counted twice in the amount to set aside, once in its series and again in its category.
- A cost on the list whose figure cannot be opened down to its transactions.
- A found series the household has turned down coming back.
- Questions the household has to answer more than once.

## Approaches

Decided with the user.

- **A. Costs listed by hand.** Simple, and the household knows its costs. Turned down: the history from 2019 already holds the answer, and a list from memory misses things.
- **B. Categories as the unit.** Tick the categories to save for. Turned down by the user: "not all costs inside a category are yearly". It survives as one kind of cost, for categories that are lumpy as a whole.
- **C. Series found from payments, confirmed by hand, plus categories and costs of their own (chosen).** The app proposes, the household decides once, and the list stays explained.

How the question is asked, decided on the canvas: first "Does it come back?" (Yes or No), then a **Save for it** tick on the list, on by default for anything less often than monthly. Turned down: three keys on each found row ("Set aside for", "Recurs", "Not this"), which asked two questions at once and could not hold the planned switch to yearly.

## Series

A series is found by a pure function over the lens's transactions, categorised, in the browser, `client/src/recurs/series.ts`. It runs at load and after every change, as categorising does.

- **What it reads.** The owner set's transactions that are money out, in euros, not between own accounts, not marked one-off, with a counterparty key (`counterpartyKey` in `shared/src/categories/text.ts`), and whose category is not in the groups `income`, `between-us` or `not-spending`. Uncategorised transactions are read.
- **By counterparty**, then **by amount**: within one counterparty key, the payments sorted by amount split wherever an amount is more than 1.25 times the one before it. So a price that rises a few percent a year stays one series, and two different yearly costs at one counterparty (the municipal tax and the water board, collected by one office) are two.
- **By rhythm**, within each amount group, in date order:

  | Rhythm      | Gap between payments | At least | A year |
  | ----------- | -------------------- | -------- | ------ |
  | Monthly     | 26 to 35 days        | 4        | 12     |
  | Quarterly   | 84 to 98 days        | 3        | 4      |
  | Half-yearly | 175 to 190 days      | 3        | 2      |
  | Yearly      | 350 to 380 days      | 2        | 1      |

  A chain starts at a payment and takes, each time, the next payment whose gap from the last one it took is in the window; a payment that comes sooner is passed over, and the chain ends when none is in the window. A chain is a series when it has at least the payments the table asks for, and the group's payments it passed over between its first and last date are at most a quarter of its own, rounded down. Rhythms are tried in the table's order, each over the payments not yet in a series, so a monthly series is never read as a yearly one, and a one-off between two yearly payments is left out of the series. These numbers are the starting point; the fixture test below decides.

- **Ended.** A series has ended when its next payment, its last one plus the rhythm in calendar months, is more than half the rhythm in the past. A series that ended is still a series, so a confirmed cost whose series stopped can say so.
- **What it gives**, for each series: the counterparty key and the name shown, the rhythm, its payments, the latest payment and its date, the latest change of amount (the payment it changed on, and the amount before), the next payment's month, whether it ended, and its **anchors**: the identities of its most recent 12 payments.
- **A series is known by its payments**, not by a rule. A stored cost or a turned-down series holds the anchors it had when it was answered; a found series is that cost, or turned down, when it contains any of them. Its old payments stay in the history, so new payments join it without a save.
- **When anchors and series do not match one to one** (the builder's call, made in review of this spec): a found series belongs to the stored entry with the most of its anchors in it, ties going to a cost over a dismissal, then to the entry listed first. Any other found series holding an entry's anchors is answered too, so it is never shown as found, but it counts for nothing and its payments are not that cost's. A cost's payments are those of the one series it was given. Every save of a cost (a tick, a rename, a basis) writes its anchors afresh from that series' most recent 12 payments, so they follow the series as it grows.

## The cost

The list is a document per owner set, `recurring/<set>.json` in `APP_DATA_DIR`, a missing file the empty document at version 0.

```json
{
  "version": 3,
  "costs": [
    {
      "id": "rc-8k2m4q7w",
      "name": "Car insurance",
      "of": { "series": [{ "account": "bnkb-joint", "source": "api", "id": "20260304-00004411" }] },
      "basis": "latest",
      "save": true
    },
    {
      "id": "rc-3p9x1d5t",
      "name": "Home and garden",
      "of": { "category": "c-4h6t0p8s" },
      "basis": "average",
      "save": true
    },
    {
      "id": "rc-6w2e8r4y",
      "name": "Home insurance",
      "of": { "series": [{ "account": "bnkb-joint", "source": "api", "id": "20261201-00003310" }] },
      "basis": "own",
      "own": { "amount": 48000, "rhythm": "yearly", "from": "2027-01" },
      "save": true
    }
  ],
  "dismissed": [
    {
      "id": "rd-5n7b3v1c",
      "of": { "series": [{ "account": "bnkb-joint", "source": "api", "id": "20261103-00002291" }] }
    }
  ]
}
```

- **A cost is of a series, a category or nothing**: `of` is `{ "series": [anchors] }`, 1 to 12 transaction identities, `{ "category": "<id>" }`, or `{ "hand": true }` for a cost added by hand.
- **`id`** is `rc-` and 8 to 16 lower-case letters and digits; a dismissal's is `rd-`. **`name`** is 1 to 100 characters, on one line, not blank. A confirmed series takes the counterparty's name, and a category the category's, until renamed.
- **`basis`** is what its amount a year is worked out from:
  - for a series, `latest` (the default: the latest payment, times the rhythm's payments a year), `last-12` (its payments in the last 12 complete calendar months) or `own`;
  - for a category, `average` (the default: its average year, below), `last-12` or `own`;
  - for a cost by hand, `own` only.
- **`own`** is present exactly when the basis is `own`: `amount` in the smallest unit, a whole number from 1 to 100,000,000; `rhythm`, one of `monthly`, `quarterly`, `half-yearly` and `yearly`; and `from`, optional, a month as `YYYY-MM`, the month it is next due. That is how a planned switch is written: the insurance's series, with its own €480 yearly from January 2027. It holds until edited. What a series' own payments do after the switch is left for 5e.
- **`save`** is the tick: true when the cost is saved for, in the Irregular costs pot.
- **Each identity and each category is answered once**: a transaction is an anchor in at most one cost or dismissal, and a category is the `of` of at most one cost or dismissal, in the whole document.
- **At most 500 costs and 1,000 dismissals.** A dismissal is `{ id, of }`, with `of` a series' anchors or a category.
- **Saved as a change**, as trips are: `{"version": 3, "put": [cost, …], "remove": ["rc-…"], "dismiss": [dismissal, …], "restore": ["rd-…"]}`, at `POST /api/recurring/<set>`, by a member. A put replaces the cost with that id or adds it; a remove or restore of an id that is not there, and an empty change, are refused. The document after the change is validated whole. The server sets the version; a cost carries no `by` or `at`, since like a rule it is the household's.
- **Checked against the configuration** only for what a save adds: an anchor added must be a transaction of the set's accounts. **Against the categories**, on every save: a category in `of` must be an id in the categories, deleted and merged ones included. What was valid when saved stays saved, and stays inert while it no longer fits: a cost whose series is no longer found, or whose category is deleted, is shown with the signal and "Not found in your history any more", and counts nothing. A merged category is followed to the category it was merged into.
- **A stale version** is applied again by the client on top of the newer document, unless the other person's save changed one of the same costs or dismissals; then it shows their version, in the words the trips use, with "Apply again". An answer whose series or category the newer document has already answered, by the other person's Yes or No, is dropped from the change rather than sent, and the screen says so: "Tom already answered Basic-Fit Nederland B.V." Only what is left is sent; with nothing left, nothing is. (The builder's call, made in review of this spec.)
- **A save logs one line**, `document kind=recurring outcome=<saved|stale|invalid> version=<n>`, with nothing of the costs in it.
- **`GET /api/data`** carries each of the person's sets' documents, as it carries the trips. The body limit of 512 KiB applies, as to the other writes of documents.

## Amounts

Pure functions in `client/src/recurs/amounts.ts`, over the series and the same monthly sums Totals reads (`monthlySums` in `client/src/totals/counting.ts`), so a category's year here is the year Totals shows, less what is said below.

- **A category's average year** is its spending (money out less money in, as Totals counts a category) over the most recent complete calendar years before this one, up to three, in which the set has transactions from January on, one-offs left out, and **the payments of every series on the list left out**, ticked or not, so no payment counts twice. With no such year it is the last 12 complete months, and it says so.
- **`last-12`** is the last 12 complete calendar months, the current month left out, as on Income.
- **A cost's month** is its year divided by 12. The list shows whole euros, and its totals add the unrounded amounts before rounding, so the rows may differ from the total by a euro. That is the steady amount: what to set aside each month so the costs are covered over a year. Whether a pot holds enough at the moment a cost falls due is 5e's twelve months ahead.
- **When it is next due:** a series, the month of its next payment ("Mar 2027"); an own amount with `from`, that month; a category, the months that held at least a fifth of its spending over the years its average is made of ("Feb and Jul"), or "Through the year" when none did.
- **An ended series counts nothing** on the bases `latest` and `last-12`: it has stopped, and saving for it would overstate the amount. On `own` it keeps counting, since that is a plan, such as the insurance switched to yearly. (The builder's call, made in review of this spec.)
- **The amount to set aside** is the sum of the ticked costs' months. A cost that counts nothing (not found, deleted, or ended) adds nothing, and the list says so; the lead's "8 of the 22" counts the costs that count.

## The screen

**What recurs**, at `/what-recurs`, after Trips in the menu, over the lens. The menu entry carries the count of what is found and not yet answered, with the signal dot, as the inbox's does. The layout is the canvas's.

- **The lead**: "Save €676 a month for 8 of the 22 costs that recur: €8,114 a year." Under it, quietly: "The ticked costs make up the Irregular costs pot." With nothing confirmed yet: "Nothing is on the list yet. Below is what recurs in your history, to look at." With nothing found either: "Nothing recurs in your history yet."
- **Add a cost by hand**, at the top right: a sheet that adds either a category, from the categories not yet answered, or a cost of its own, with a name, an amount, a rhythm and the month it is next due.
- **Found in your history**: what is found and not yet answered, newest change first. Each row is the counterparty or category, the rhythm ("Yearly, Jan · 6 times", "Quarterly · since 2022", "Category, average year"), the latest payment, what it comes to a year, what Yes will do ("Saved for" or "Not saved"), and the question "Does it come back?" with **Yes** and **No**.
  - **What is found**: every series that has not ended, and every category of the `irregular` group with spending in the years its average would be made of, that is not on the list and not turned down.
  - **Yes** adds it to the list, ticked when its rhythm is less often than monthly and for every category. **No** turns it down; it is not found again. Under the table: "A series is the same counterparty at a steady rhythm and a similar amount. Yes adds it to the list below, ticked to save for if it comes less often than monthly; the tick can be changed there. No hides it for good."
  - **Turned down** costs are folded at the bottom of the screen, as deleted categories are, each with "Bring back".
  - With nothing to answer the section is a single line: "Nothing new found in your history."
- **What recurs**, the list: the ticked costs first, then a subtotal row, "Saved for: Irregular costs", with the year and the month; then, under "Not saved for: paid from each month's money", the unticked costs, three shown and the rest behind "11 more, €539 a month", and their total in the foot. Each row is the name, what it is based on ("Series, yearly", "Category, average year", "Series, to yearly in Jan", "Our own amount"), when it is next due, a year, a month, and the **Save for it** tick, which saves as soon as it changes. Within each part, by the amount a year, largest first. A cost that counts nothing shows the signal in place of its basis, with "Not found in your history any more", or "Ended: last paid in June 2026" when its series stopped, and its year and month empty; the panel offers Remove from What recurs, or an amount of their own.
- **A cost's panel**, beside the list on a laptop and a sheet on a phone, opened from its row:
  - for a category: what it comes to and why, in one sentence ("€1,500 a year, so €125 a month. The average of 2023, 2024 and 2025, leaving out the new washing machine (one-off, €890)."), then its years, each with its cost and number of payments, the current year so far muted, each year opening Transactions on its payments; and a line saying what it leaves out because a series on the list has it;
  - for a series: its payments, newest first, the latest change ("€38.20 since March 2026, was €36.75"), and the whole series opening Transactions on its payments;
  - **Based on**, as radios: for a series "The latest payment, n a year", "The last 12 months", "An amount of our own"; for a category "Average of the last 3 complete years", "The last 12 months", "An amount of our own". An amount of their own opens the amount, the rhythm and "From" fields;
  - **Save for it, in Irregular costs**, the same tick as the row's; **Rename**; and **Remove from What recurs**, which puts it back among what is found.
- **Transactions** opens on a cost's payments, or a year of them, through a filter set only by that link and shown as a chip, as the Savings filter is.
- **On a phone**, as on the canvas: one found item at a time with its question, the rest named under it; the list with the tick at each row's left and the amount at its right, opening the sheet; the unticked costs as one row, "14 not saved for, €1,912".
- **Copy** is in `client/src/copy.ts`, amounts and months through `client/src/format.ts`.

## Fixtures

The screens must show the real thing under `npm run dev`, and the tests must prove what the code finds, so the generator plants what the detection has to find and what it must not.

- **Already in the generator**: yearly payments (the roadside membership in January, indexed, the energy settlement, the municipal tax, the car's inspection), quarterly and monthly costs, price rises, several years of the irregular categories and trips, and one-offs.
- **To plant**:
  - a monthly subscription cancelled in 2025, so a series has ended;
  - an insurance paid monthly until December 2024 and yearly from January 2025: an ended monthly series and a yearly one;
  - two different yearly costs from one counterparty, in different months and at different amounts;
  - a one-off at a counterparty that also recurs, at a different amount;
  - a yearly payment whose date falls on a weekend and moves to the Monday.
- **Decoys it must not report**: weekly groceries at one shop, and payments at a counterparty with no steady rhythm.
- **A fixture test** (`fixtures/recurs.test.ts`) runs the detection over each owner set of the generated archive, categorised with the fixture documents, and checks it finds exactly the planted series, by counterparty, rhythm and whether ended, and none of the decoys. A change to the generator that adds or removes a recurring payment updates the test's list on purpose.
- **Hand-written documents**, `fixtures/app-data/recurring/<set>.json`, checked by `fixtures/app-data.test.ts` against the real code: in the joint set, some costs confirmed (series and categories, one with its own amount to yearly), one turned down, and three found left to answer, as on the canvas; in each private set, a short list.

## Tests

- **Tier 1**: the detection (each rhythm, the windows' edges, the split by amount, drift, the passed-over one-off, the weekend shift, ended, a weekly decoy, anchors re-finding a series after new payments), the amounts (each basis, years with and without a January, a series left out of its category, one-offs, rounding of the totals, next due), the document's validation (every rule above, positions not values), the change.
- **Tier 2s**: `POST /api/recurring/<set>`: saved, stale, invalid, a non-member's `404`, an anchor outside the set refused, the log line.
- **The screen**: what the client's tests already cover for a screen, over the fixtures: the lead, Yes and No, the tick, the panel's basis.

## Docs to change when the slice is built

- [app.md](../app.md): the document under Storing what people write and a section of its own; the route; the screen under Screens, ten screens; `recurring/` among the directories created on first write.
- [user-stories.md](../user-stories.md): B3 answered, and B1's "found in our history and confirmed by us" answered for what is found.
- [architecture.md](../architecture.md): 5d's line, What recurs built.
- [testing.md](../testing.md): the fixture test.

## 5e, as designed with it

Not built in this slice. Written down so this slice's document fits it; 5e gets its own spec, from this and the canvas ("5e · Pots", "Which pot it came from", "A goal", "Twelve months ahead").

**Decided by the user:**

- **One Irregular costs pot**, fed by the ticked costs of What recurs, showing the costs it is made of. Other pots, such as a buffer or a goal, are made by hand.
- **The savings balance is computed**: 0 at an account's opening, plus every transfer seen. The bank cannot give savings accounts to the API, so `fetch: false` stays. The new bank's savings accounts opened inside the archive, with their first deposit from a visible account, so their balance is complete; a closed account needs no starting balance. Interest, as far as the household knows, arrives as a visible transaction. Payments straight from a savings account to someone else are not possible. A transfer between two savings accounts is possible but has not happened: it is the one blind spot.
- **Pots fill from what is moved to savings** (D11), in an order the household sets, and money can be moved between pots by hand. Pots start today, not in the past.
- **A pot is drawn by the transfer out of savings**, not by the cost it paid for: each transfer out of savings names its pot.

**Proposed on the canvas, not yet confirmed:**

- Pots belong to a lens, an owner set.
- Each month's money moved to savings fills the pots in order, each up to its month, Irregular costs first, with a line for a shortfall.
- Planned costs and expected income are entered by hand, each planned cost naming its pot.
- A transfer out of savings without a pot waits, as an uncategorised transaction does, on Pots and in the inbox, with a pot suggested from the listed costs paid since the last transfer out, and a split over pots allowed.
- An optional "Check against the bank", with dated corrections.
- The fixtures' bank switch moves the old joint savings through the joint account, as production's did, and a small transfer between two savings accounts elsewhere tests the blind spot.

## What moved while building

The slice shipped as specified, apart from the following. Each is now written into [app.md](../app.md) and [testing.md](../testing.md).

- **Detection gained a rule against chance visits.** After all rhythms, a candidate series is dropped when the counterparty's read payments in any amount group, dated strictly between its first and last payment, that belong to no candidate number more than a quarter of its own, rounded down, so chance visits to a shop are not a series. The within-group passed-over count is taken over the payments still left at that rhythm.
- **The lead has a fourth state**, for costs on the list with none ticked: "Nothing is saved for yet. N costs recur, paid from each month's money."
- **A category with no complete year** reads "The last 12 months, as no complete year is held yet."
- **A dismissal whose payments are gone** shows "Payments no longer in your history".
- **Add a cost by hand offers only categories of the three spending groups**, not every category not yet answered.
- **When the other person changed a cost first**, the tick and the basis show their version with a notice and no "Apply again"; Rename, an own amount and Add offer "Apply again".
- **The category sentence names up to two left-out one-offs** by note (or counterparty) and amount, and otherwise gives their count.
- **A category's last 12 months counts as Totals counts a category**, and the Transactions filter `/transactions?recurs=<id>[&year=<yyyy>]`, under the chip "What recurs: <name>[, <year>]", shows exactly the rows a figure is made of.
- **The menu's count is per lens** and reads the same clock as the screen.
- **The fixtures changed more than the spec's list.** The municipal tax became one yearly payment in March (it was ten instalments), the water board a second yearly payment from the same office in October, the newspaper stops after June 2025, the insurance turns from monthly to yearly in January 2025, and the roadside membership has one extra payment in August 2024; the joint set's list dismisses a streaming subscription. The archive is about 9,100 records, and 8,819 transactions in the view.
- **Merged categories count once.** Two costs resolving to the same category after a merge count it once, the first in the document; the other has the state "merged", reads "Counted under <name>", counts nothing and can be removed. Add a cost by hand resolves merges before it hides a category.
- **An answer follows its series past a gap or a price rise.** An entry whose series has ended takes over the unanswered series at the same counterparty and rhythm that starts after its last payment, so a dismissal stays hidden and a cost counts the continuation; and a cost's series claims, backwards, each ended series at the same counterparty and rhythm that ended before it began, so a save that moves its anchors to the continuation does not put the earlier payments back into its category. A dismissal hides the series it reaches but leaves its category whole. Amounts are not compared, so a different cost at the same counterparty and rhythm that ended before the claimed one began is taken for its earlier run; it only moves that category's average, since an ended series is never found. The spec's anchor matching alone brought a turned-down series back.
- **A save's anchors leave out those another entry holds**, keeping the cost's own when none is free, so one edit cannot make the document invalid.
- **A category's panel has "Show all n in Transactions"** (also for last 12 months and the fallback) and the current year so far as a muted last row that opens Transactions on that year; neither is in the average.
- **An own month already past** is no longer the next due month.
- **Small:** a refusal names the cost it was about; focus moves on after Yes or No; with ticked costs that count nothing the lead says "N costs are ticked, and none counts now."
