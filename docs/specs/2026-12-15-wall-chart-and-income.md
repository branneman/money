# The wall chart, and income over time

The app's first two charts, the rest of 5d-2: **the wall chart**, what came in and what went out per month over the lens's whole history, as in _Your Money or Your Life_ ([user-stories.md](../user-stories.md), D3), and **income over time**, the lens's income per month with its average and, when the income is flexible, its lowest month (D10). Both are drawn by the app's own SVG parts, with no chart library, and both carry the one-offs switch of [the one-offs spec](2026-12-15-one-offs.md), which they build on.

The design was agreed on the Design canvas, pages "Wall chart" (variant B) and "Income", on 2026-12-15. Decided in conversation that day:

- **No chart library.** A small set of the client's own SVG parts: a linear scale with round ticks, a month axis, lines, bars and a readout. Bars and lines on one axis over at most a few hundred months need nothing more, and the parts follow the tokens, the table under every chart and the keyboard like the rest of the client.
- **The wall chart is variant B**: each line is the average of the twelve months up to each month, over the faint line of each month on its own.
- **Income's low line is the lowest month in the chart**, shown only when the income is flexible: someone with a flexible income wants to know their lowest month; someone on a salary that is the same most months, with only bonus months apart, does not need it.

## Why

The household's longer-run questions are "are we getting better or worse, year on year?" and "what income can we plan on?". Totals answers a year at a time in a table; these answer over the whole history, where a chart is the right tool (principle 7: a chart for the long run).

## Goals

- **Wall chart**, a screen in the menu after Totals, at `/wall-chart`.
- **Income**, a screen after it, at `/income`.
- The chart parts in `client/src/charts/`, used by both and by any later chart.
- Each screen's own **Leave out one-offs** switch, off by default, as on Totals.

## Non-goals

- Income per person across the household: Ours showing both people's income, and the low line there when either of them has a flexible income. It needs the other person's private income, which a person's browser never receives until the partner's private accounts can be read at arm's length (F2), later in 5d with its security review. Until then each lens shows its own income group.
- Months whose history is incomplete (principle 15) and an "as of" line: with how complete each account's history is, later in 5d.
- Payday periods (5f), savings (D11), inflation (D6), normal-month comparisons (D4).
- Any change on the server: both screens are computed in the browser from the store, as Totals is.

## Anti-goals

- No red or green, no judgement in words or colour: "more has gone out than come in" is said as plainly as its opposite.
- A chart whose numbers are nowhere else: a table under each chart holds them.
- A chart only a mouse can read: the chosen month moves by keyboard and by tap, and the readout is text.
- Dates, months or switches in the address.

## What both charts count

- The same sums as Totals, through the same code, so the three screens never disagree: income is the `income` group, money in less money out; spending is the three spending groups, money out less money in; in from and out to our other lenses are `between-us`'s money in and money out. Transfers between own accounts, `not-spending`, uncategorised transactions and other currencies are in neither chart, and a line under the chart says so when the months shown hold uncategorised transactions or other currencies, in Totals' words.
- **The months shown** run from the month of the lens's earliest transaction to the last complete month. The current month is in no chart, line or table; the line under the table says so: "December so far is in neither the chart nor the table." A lens with no complete month shows "Nothing to chart yet: the first full month is December." and no chart; one with no transactions shows Totals' empty line.
- **Leave out one-offs**: a switch above the chart, shown when the lens has a one-off, off by default. On, every number on the screen leaves out every one-off, as on Totals, and the line under the table says "Leaving out n one-offs."; off, months holding one are marked (below) and the line says "These months hold n one-offs.". Counted as on Totals, over the months shown.
- **Kept in the page's memory per lens**: the switch and the chosen month, so Back from Transactions or Totals returns to the screen as it was. A reload, or arriving from the menu after a full load, opens afresh: the switch off, the latest month chosen.

## The chart parts

- **A linear scale** from a domain to a pixel range, and **round ticks**: 1, 2 or 5 times a power of ten, four to six of them, covering the domain and always including 0. One axis per chart, in euros, labelled with whole euros through `format.ts` ("€3,000"), the gridlines hairlines.
- **A month axis**: one slot per month, the year under each January and under the first month, and on a narrow chart only the years.
- **Lines** of 2 px with round joins, **bars** with a gap of at least 1 px, a **ring** of the line's or bar's colour around a point, in the money-in and money-out colours of visual-design.md. A faint line is 1 px in the same colour at 35% opacity.
- **A direct label** at the right end of each line, and a small legend above the chart naming every mark the chart uses.
- **The chosen month.** The chart area is one focusable element with a visible focus ring. Hovering a month chooses it; a tap chooses it; with focus, ← and → move a month, Home and End go to the first and last. A thin vertical rule marks it. The readout (below each chart) follows it, and is `aria-live="polite"`. The chart is an image to assistive technology, named by its title, and the readout and the table carry its numbers.
- **Sizes** follow the panel's width, measured, so the chart fills it from a 320 px phone to a wide screen; the chart's height is fixed per screen (about 320 px on a laptop, 240 px on a phone).

## Wall chart

- **The lines**: **Came in**, income and money in from our other lenses, in the money-in colour, and **Went out**, spending and money out to them, in the money-out colour. Each is the average of the twelve months up to and including each month, starting at the twelfth month of the lens's history. Behind each, the faint line of each month on its own, from the first month. A lens with fewer than twelve months has no averages: its monthly lines are drawn at full weight, and the muted line says "Twelve months are needed for the average; this lens has 7."
- **The title states the finding**, worked out from the averages:
  - "Averaged over 12 months, more has come in than gone out since March 2025.", where March 2025 is the first month of the run of months, up to the latest, in which the averaged Came in is at least the averaged Went out;
  - "… more has gone out than come in since …" when the latest month's averaged Went out is the larger;
  - when the run starts at the first averaged month: "Averaged over 12 months, more has come in than gone out in every month shown." (or gone out);
  - with no averages, the same sentences over the months themselves, without "Averaged over 12 months, ".
- **The muted line** under the title: "Ours, Aug 2023 to Nov 2026, in euros. The lines are the average of the 12 months up to each month; each month on its own is the faint line behind. Came in is income and money in from our other lenses; went out is spending and money out to them."
- **A one-off**, with the switch off, is a ring on the faint line's point of its month, on the line its money is in.
- **The readout** for the chosen month: its name; two columns, **12 months, a month** and **This month**; rows Came in, Went out, Kept (Kept = Came in − Went out, `−` when negative). Under them, each one-off of the month: "One-off: New washing machine, €890" (its note, or else its counterparty), three at most, then "and n more". Before the twelfth month the first column is `–`.
- **The table under it**, per calendar year, oldest first: Year, Months ("Aug – Dec", "12", or "Jan – Nov" with "so far" for the current year), Came in, Went out, Kept, Kept per month; then **All**, over every month shown. Whole euros. A year's name is a key that opens Totals on that year: its twelve months ending with its December, or with the last complete month for the current year, the switch carried over; the amounts are plain text, since no one filter of Transactions selects exactly what Came in or Went out counts.
- **On a phone** (below 52em, as Totals switches): the same chart, narrow; the readout under it, in full; the table per year with Year, Came in, Went out, Kept.

## Income

- **The bars**: the lens's income per month, money in less money out of the `income` group, in the money-in colour, one bar per month from the first month shown. A month whose income is negative draws its bar below 0; the scale then includes it.
- **The average**: a dashed hairline across the chart at the average of the months shown, labelled at its right end, "Average €3,410".
- **Flexible or steady.** Income is **steady** when, of the last twelve months shown (all of them when fewer), at least three quarters are within 5% of their median month; otherwise it is **flexible**. With fewer than three months it is neither, and no low line is drawn. With the switch on, the months are the ones it shows. (Holiday pay and bonus months fall outside the 5% but leave three quarters inside; a freelance or shift income does not.)
- **The low line**, only when flexible: a second dashed hairline at the lowest month of the months shown, labelled "Lowest €2,150"; when months tie, the latest is the lowest. Months with no income count: a month at €0 is the lowest.
- **The title**: "Income averaged €3,410 a month over 40 months.", and, only when flexible, the line under it: "Lowest: €2,150 in August 2025."
- **The muted line**: "Mila, Aug 2023 to Nov 2026: the Income group, per calendar month, in euros." When steady, it adds: "The same most months, so no lowest month is drawn."
- **A one-off**, with the switch off, is a ring on its month's bar, and "one-off included" (visually hidden, and a small ring by the amount) in the table's cell.
- **The readout** for the chosen month: "August 2025", "€2,150 in 3 payments." and **Show its 3 payments**, which opens Transactions on every account of the lens, the income group's categories, the month's dates, and, with the switch on, Leave out one-offs, in the page's memory as Totals' cells do (`navigate` with `inPage`). "Payments" counts the transactions the filters would show.
- **The table under it** on a laptop: years as rows, oldest first, Jan to Dec as columns and **Average** last; an **Average** row per calendar month at the foot, over the months shown, so a season's low months show as a column. Cells before the lens's history and after the last complete month are `–`; the current year's row is marked "so far". Every amount is a key that opens its month's payments, named "August 2025: €2,150. Show its payments.". On a phone: Year, Lowest, Average, Highest, each year's lowest a key to its month.
- **Ours** shows its own income group, mostly interest; the note under the chart says nothing more, since the household view waits on F2 (non-goals).

## Copy

Every word through `copy.ts`, every amount and month through `format.ts`. The sentences above are the copy; the menu's names are "Wall chart" and "Income".

## Docs

- [app.md](../app.md): the two screens' bullets, the routes `/wall-chart` and `/income`, and the client's chart parts under The client ("Libraries for charts are chosen with the screens that need them" becomes what was chosen: none).
- [visual-design.md](../visual-design.md): Charts, with what this settles: the running average over faint monthly lines, the chosen month and readout, rings for one-offs, the dashed reference lines.
- [architecture.md](../architecture.md): status and the 5d entry.
- [user-stories.md](../user-stories.md): D10's "for each person" across the household waits on F2; say so under D10.

## What moved while building

The decisions the plan settled, now in [app.md](../app.md) and [visual-design.md](../visual-design.md): (1) a lens's name in the muted lines is one member's name with a capital, or "Ours"; (2) without averages the finding has no prefix; (3) a tie counts as came in; (4) steady is within 5% of the median for three quarters of the last twelve months; (5) the wall chart counts one-offs as Totals does, Income only those in the income group, while its switch shows for any; (6) the wall chart's readout names one-offs only with the switch off; (7) a month with no income payments reads "No payments." with no key; (8) a year's key on a phone opens Totals on that year's last month; (9) the Months column's wording; (10) Income's averages are plain text; (11) the month axis marks the first month and each January; (12) direct labels sit above the right end of their line and are nudged apart.

Built differently from the spec:

- **`countedRows` is the one loop** that counts a month's sums for Totals and both charts, with `monthlySums` over it, so the three screens never disagree.
- **`OneOffSwitch`** is one component in `client/src/ui/`, shared with Totals.
- **The chart is laid out in its labels' em**: `.frame` has `font-size: var(--text-xs)`, and `Scales` carries `em`.
- **`linePath` draws a zero-length segment** for a lone point, since a path of one `M` paints nothing.
- **Direct labels moved into a gutter** at the final review: drawn above the line's end, right-aligned to the plot, they sat over the lines and the one-off rings. The plot now leaves a gutter at its right as wide as the widest label (`plotOf`'s `gutterEm`), the labels start just past the last point, and `dodgeWithin` keeps them off the month axis, which changes decision 12.
- **Income counts payments with one query** over every month shown, its filters but the dates, counted per month by booking date (`paymentsPerMonth`), in place of a query per month.
- **`References` replaces `Reference`**: it draws every dashed line and moves the labels apart with `dodgeUp`, so Average and Lowest never overlap.
- **On a phone, Lowest is a key only when its month has payments** (decision 7).
- **The chosen month is kept as a Month, not an index**, so it stays right if the months change.
- **Ours shows its own income group.** The ask that Ours show the low line when either partner's income is flexible is deferred to F2, as the spec's non-goal says.
