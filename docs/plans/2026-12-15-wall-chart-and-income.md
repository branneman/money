# The Wall Chart and Income Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two new screens in the menu after Totals: **Wall chart** (`/wall-chart`), what came in and what went out per month over the lens's whole history as running twelve-month averages over faint monthly lines, and **Income** (`/income`), the lens's income per month as bars with its average and, when flexible, its lowest month. Each has a table under it and its own Leave out one-offs switch, and both are drawn by the client's own SVG parts.

**Architecture:** Totals' row loop moves into one pure function (`countedRows`), which the Totals table and a new per-month sum (`monthlySums`) both read, so the three screens count the same way and cannot disagree. Pure chart maths (scale, round ticks, month axis, slots, paths, running average) and a small set of SVG parts live in `client/src/charts/`. Each screen keeps its numbers in a pure module (`client/src/wall-chart/wall.ts`, `client/src/income/income.ts`) and draws them in one component. The switch and the chosen month are kept in the page's memory per lens, as Totals keeps its own. Nothing changes on the server.

**Tech Stack:** TypeScript without a build step, React 19 bundled by esbuild, SVG drawn by the client's own components (no chart library), `node:test` through `npm test`.

**Spec:** `docs/specs/2026-12-15-wall-chart-and-income.md`. Read it before any task; it is the authority, and its sentences are the copy. It builds on `docs/specs/2026-12-15-one-offs.md`. The design is on the Design canvas, pages "Wall chart" (variant B) and "Income".

**Runs after the one-offs plan** (`docs/plans/2026-12-15-one-offs.md`). Before Task 1, rebase this branch onto `main` with that slice landed, run `npm ci` in the worktree, and read `client/src/totals/table.ts`, `kept.ts`, `opening.ts` and `Totals.tsx` as they are then. This plan uses these names from it exactly:

- `Row = { transaction: Transaction; categorised: Categorised; oneOff: OneOff | null }` (`client/src/transactions/query.ts`); `OneOff = { transaction: TransactionRef; note?: string; by: string; at: string }` (`@money/shared`).
- `Filters.oneOffs: "only" | "without" | null`.
- `totalsTable` input `leaveOutOneOffs: boolean`; `TotalsTable.oneOffs: number`, counted inside the table's own loop.
- `TotalsKept = { end: Month; month: Month | null; leaveOut: boolean }`, `totalsKey(lensKey)`, `totalsKeptOf(value, latest, earliest)`; `leavesOutOneOffs(on: boolean, rows: readonly Row[]): boolean` (all in `client/src/totals/kept.ts`).
- `viewForCell(opens, from, to, leaveOutOneOffs: boolean): View` and `keptForCell(view, opening)` (`client/src/totals/opening.ts`).
- `oneOffCopy.leaveOut` ("Leave out one-offs"), `oneOffCopy.holds(n)` ("These months hold n one-offs."), `oneOffCopy.leavingOut(n)` ("Leaving out n one-offs.").
- `navigate(place, { inPage: true })` (`client/src/app/screen.ts`).

## Global Constraints

- Read `CLAUDE.md` first. TypeScript erasable syntax only (no `enum`, `namespace`, parameter properties); relative imports carry `.ts`/`.tsx`; type-only imports use `import type`.
- Functional style: logic in pure functions over immutable data, today read once by the screen and passed in. Fakes, not mocks; tests are `*.test.ts` next to the code, run with `npm test` (never a bare `node --test`). Client tests are pure-function tests; there are no component tests.
- No silent error handling: no empty `catch`, no default that papers over missing data; an impossible state throws.
- "Every word through `copy.ts`, every amount and month through `format.ts`. The sentences above are the copy; the menu's names are "Wall chart" and "Income"." British English, calm and factual.
- "No chart library." No new dependency of any kind, runtime or development.
- "No red or green, no judgement in words or colour: "more has gone out than come in" is said as plainly as its opposite." Money in is `--color-in`, money out `--color-out` (charts only); everything else ink, muted ink or rule.
- "A chart whose numbers are nowhere else" is an anti-goal: "a table under each chart holds them."
- "A chart only a mouse can read" is an anti-goal: "the chosen month moves by keyboard and by tap, and the readout is text."
- "Dates, months or switches in the address" is an anti-goal: the addresses are exactly `/wall-chart` and `/income`.
- The Content Security Policy forbids inline style: no `style` prop anywhere, SVG included. Positions are SVG attributes (`x`, `y`, `d`, `width`, `height`); colours, weights, opacity and dashes are classes in a CSS module.
- "The same sums as Totals, through the same code, so the three screens never disagree": income is the `income` group, money in less money out; spending is `fixed-costs`, `day-to-day`, `irregular`, money out less money in; in from and out to our other lenses are `between-us`'s money in and money out. Transfers between own accounts, `not-spending`, uncategorised transactions and other currencies are in neither chart.
- "The months shown run from the month of the lens's earliest transaction to the last complete month. The current month is in no chart, line or table."
- "Leave out one-offs: a switch above the chart, shown when the lens has a one-off, off by default." The switch in force is `leavesOutOneOffs(on, rows)`.
- "Kept in the page's memory per lens: the switch and the chosen month … A reload, or arriving from the menu after a full load, opens afresh: the switch off, the latest month chosen."
- The view switch is 52em, through `useWide` (`client/src/ui/wide.ts`), as Totals and Rules switch. Chart heights: 320 px at or above it, 240 px below.
- Amounts are integers in cents throughout the models; only `format.ts` turns them into text. Whole euros through `formatWholeEuros`; months through `formatMonth` ("Aug 2023"), `formatMonthLong` ("August 2025"), `formatMonthShort` ("Aug"), `formatMonthName` ("December").
- All data synthetic; no bank is named anywhere; every invented IBAN uses check digits `00`.
- Commits: conventional, `type(scope): message`, scope `client` (none for `docs:`); each message ends with the line `Claude-Session: https://claude.ai/code/session_01WpKvq6cpyphoZWK7n62QeQ`. The pre-commit hook runs `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm test`; never `--no-verify`. Run `npm run format` before committing.
- "A decision made while building goes into the durable doc, not only the spec": `docs/app.md`, `docs/visual-design.md`, `docs/architecture.md` and `docs/user-stories.md` are complete by Task 8.

## Decisions on what the spec leaves open

Settled here, so no task has to guess; Task 8 writes them into the docs.

1. **A lens's name in the muted lines**: one member, that person's name with a capital ("Mila"), as `sheetCopy.owners` writes it; several, `copy.lensOurs` ("Ours"). The spec's two examples use both.
2. **Without averages** the finding is the same sentence with a capital and no prefix: "More has come in than gone out since March 2025." The muted line puts "Twelve months are needed for the average; this lens has 7." in place of the sentence about the lines, keeping the first and last sentences.
3. **A tie counts as came in**: the run for "come in" is the months where Came in is at least Went out, as the spec says; "gone out" is where Went out is larger.
4. **Steady** compares each of the last twelve months (all, when fewer) with their median (the mean of the two middle months for an even count): within 5% is `|cents − median| ≤ 0.05 × |median|`, and steady is `within × 4 ≥ count × 3`. A median of 0 makes only €0 months within it, so a lens with no income is steady and draws no low line.
5. **Which one-offs each screen counts.** The wall chart counts exactly as Totals does over the months shown (uncategorised one-offs included), so the two screens' lines agree. Income counts only the one-offs in the `income` group, since they are the only ones its numbers can leave out; its switch still shows whenever the lens has a one-off, as the spec says.
6. **The wall chart's readout names a month's one-offs only with the switch off**, as the rings are only drawn then; largest first; a one-off's name is its note, or else its counterparty name, or else none ("One-off: €890").
7. **A month with no income payments** reads "No payments." in the readout, with no Show key, and its table cell is plain `0`, not a key (a `–` is only before the history and after the last complete month). A month with payments is a key even when they net to €0.
8. **A year's key on a phone** opens Totals on that year's last month on its own (`month: end`), since a phone's Totals is one month; on a laptop it opens the twelve months (`month: null`).
9. **The wall table's Months column**: "12" for a whole year, the short month alone for a year of one month ("Aug"), otherwise "Aug – Dec"; the current year adds "so far". **All** shows the count of months shown.
10. **Income's table**: the Average column is each year's own average over its months shown; the foot's corner is the average of all months shown (the title's number); averages are plain text, not keys.
11. **The month axis** marks the first month and each January; on a laptop with the short month and the year under it, on a narrow chart the year alone. The first month's mark is left out when a January follows within three months, so the two never overlap.
12. **Direct labels** sit just above the right end of their line, right-aligned to the plot's edge, nudged apart when they would overlap.

## Review Focus

1. **A lens with fewer than twelve months, or exactly twelve.** Fewer: no averaged line, the monthly lines at full weight, the readout's first column `–`, the finding over the months themselves and the muted line's "this lens has 7". Exactly twelve: one averaged point at the last month, and the finding says "in every month shown". Task 4 tests `runningAverage` and `wallFinding` at 11 and 12 months.
2. **Income at or below zero.** A month with no income is €0 and can be the lowest (ties go to the latest); a month whose refunds outweigh its pay draws below 0 and the scale takes it in; a lens with no income at all is steady and draws no low line. Task 2 tests `domainOf` and `roundTicks` with a negative minimum; Task 6 tests `lowestMonth` with two €0 months and `incomeKind` over all-zero months.
3. **What was kept no longer fits.** A chosen month kept before the lens's history changed, or one no longer among the months shown, opens afresh rather than throwing; a switch kept on after the lens's last one-off went leaves nothing silently out. Task 3 tests `chartKeptOf` with a month outside the months shown; Tasks 5 and 7 pass only `leavesOutOneOffs(leaveOut, rows)` (tested in the one-offs slice) to the sums, the rings and the payments' view, never the kept value itself.
4. **Many months on a narrow phone** (2019 to 2026, about 96 months in 320 px): every bar keeps a gap of at least 1 px, the axis shows only years with no overlapping first label, and a hover or tap at either edge chooses the first or the last month, never an index outside. Task 2 tests `barWidth` at a 2.7 px slot, `slotAt` beyond both edges, and `monthTicks` for a history starting in November.
5. **A year's key opening Totals.** The kept value it writes must pass `totalsKeptOf`, or Totals opens afresh and the click seems to do nothing; the current year's end is the last complete month, not December, and the switch is carried. Task 4 tests `totalsForYear`'s round trip through `totalsKeptOf` for a past year, the current year, the lens's first year, wide and narrow.

---

### Task 1: One loop for what Totals counts, and the sums per month

**Files:**

- Create: `client/src/totals/counting.ts`, `client/src/totals/counting.test.ts`
- Modify: `client/src/totals/table.ts` (its loop becomes a call to `countedRows`), `client/src/totals/months.ts`, `client/src/totals/months.test.ts`
- Test: `client/src/totals/table.test.ts` (unchanged; it must stay green)

**Interfaces:**

- Consumes: `Row.oneOff`, the table's `leaveOutOneOffs` and `oneOffs` (one-offs plan, Task 6).
- Produces, in `counting.ts`:
  - `type CountedRow = { row: Row; month: Month; key: string; group: Group | null; direction: "in" | "out" | null }` — `key` is the category id, or `"uncategorised"` with `group` null; `direction` only for `between-us`, from the amount's sign.
  - `type Counted = { counted: CountedRow[]; oneOffs: CountedRow[]; otherCurrencies: number; hasUncategorised: boolean }` — `counted` are the rows every total sums (one-offs left out when asked); `oneOffs` are the one-offs among the rows that would be summed, whether left out or not.
  - `countedRows(input: { rows: readonly Row[]; categories: readonly Category[]; months: ReadonlySet<Month>; leaveOutOneOffs: boolean; periodOf?: PeriodOf }): Counted` — exactly the table's loop today, in its order: own → skip; uncategorised, or a category in use (else throw "a transaction is categorised as a category that is not in use"); `not-spending` → skip; month not in `months` → skip; uncategorised → `hasUncategorised`; not EUR → `otherCurrencies += 1`, skip; then a one-off is pushed to `oneOffs` and, when `leaveOutOneOffs`, skipped.
  - `type MonthSums = { month: Month; income: number; spending: number; moneyIn: number; moneyOut: number }` — cents; `income` in less out of `income`; `spending` out less in of the three spending groups (positive when spent); `moneyIn` and `moneyOut` the `between-us` money in and out, both positive.
  - `type Monthly = { months: MonthSums[]; oneOffs: CountedRow[]; otherCurrencies: number; hasUncategorised: boolean }`.
  - `monthlySums(input: { rows: readonly Row[]; categories: readonly Category[]; months: readonly Month[]; leaveOutOneOffs: boolean; periodOf?: PeriodOf }): Monthly` — `months` in the order given, a month with nothing all zeros; built from `countedRows`.
- Produces, in `months.ts`: `monthsBetween(from: Month, to: Month): Month[]` — inclusive, oldest first, `[]` when `from > to`.
- `totalsTable` keeps its signature and output; its body reads `countedRows` (`withRows` and the sums from `counted`, `oneOffs: counted.oneOffs.length`).

- [ ] **Step 1: Write the failing tests.**
  - `months.test.ts`: `monthsBetween runs over a year's end, and is empty when the order is wrong` — `monthsBetween("2025-11", "2026-02")` is `["2025-11", "2025-12", "2026-01", "2026-02"]`; `monthsBetween("2026-03", "2026-03")` is `["2026-03"]`; `monthsBetween("2026-12", "2026-11")` is `[]`.
  - `counting.test.ts` (build rows and categories as `table.test.ts` does, with `oneOff: null` or a mark):
    - `the sums per month are the totals' own lines` — over three months with salary, a refund in groceries, rent, a between-us payment in and one out, a `not-spending` tax payment, an own transfer, an uncategorised row and a GBP row: for each month, `income` equals the `group`/`income` line's cell, `spending` the `spending` line's, `moneyIn` the `in` line's and `moneyOut` the `out` line's of `totalsTable` over the same rows with `columns` and `averaged` the three months; `otherCurrencies === 1`, `hasUncategorised === true`. Repeat with `leaveOutOneOffs: true` and a marked groceries row: still equal to the table's cells.
    - `a month with nothing is all zeros, in the order given` — months `["2026-09", "2026-10"]` with rows only in October → September's sums are `{ month: "2026-09", income: 0, spending: 0, moneyIn: 0, moneyOut: 0 }`.
    - `the one-offs are listed whether or not they are left out, and only those a total would count` — a marked groceries row, a marked salary row, a marked uncategorised row, a marked own transfer, a marked `not-spending` row, a marked GBP row and a marked row outside the months → `oneOffs` holds the first three (with `group` `day-to-day`, `income` and null) under both values of `leaveOutOneOffs`; with `true` the groceries row is not in `spending`.
    - `between us carries its direction` — a `between-us` row of +5000 has `direction: "in"`, one of −2000 `direction: "out"`; any other row `direction: null`.
- [ ] **Step 2: Run `npm test`; the new tests fail** (the module does not exist).
- [ ] **Step 3: Implement** `monthsBetween` (with `addMonths`), `countedRows`, `monthlySums`, and replace the loop in `totalsTable` with `countedRows` (`months: shown`). The header comment of `counting.ts` says it is the one place that decides what a total counts, read by Totals, the wall chart and income.
- [ ] **Step 4: `npm run typecheck && npm test` green, `table.test.ts` untouched.**
- [ ] **Step 5: Commit** `refactor(client): one loop decides what the totals count, with sums per month`.

### Task 2: The chart maths

**Files:**

- Create: `client/src/charts/scale.ts`, `layout.ts`, `axis.ts`, `series.ts`, each with its `*.test.ts`

**Interfaces:**

- Produces, in `scale.ts`:
  - `domainOf(values: readonly (number | null)[]): [number, number]` — the least and greatest of the values that are not null, and 0, so 0 is always inside.
  - `roundTicks(min: number, max: number): number[]` — in cents. The step is `{1, 2, 5} × 10^k` cents with `k ≥ 2` (whole euros), tried from €1 upwards; for each, `bottom = floor(min / step) × step`, `top = ceil(max / step) × step`, `n = (top − bottom) / step + 1`; the first step with `n ≤ 6` is taken, and while `n < 4` one more step is added at the top. Returns `bottom, bottom + step, …, top` (0 is among them since `min ≤ 0 ≤ max`).
  - `scaleLinear(domain: readonly [number, number], range: readonly [number, number]): (value: number) => number` — throws when the domain is empty (`domain[0] === domain[1]`).
- Produces, in `layout.ts` (px throughout):
  - `type Plot = { left: number; right: number; top: number; bottom: number }`.
  - `plotOf(input: { width: number; height: number; em: number; yLabelEm: number }): Plot` — `left = yLabelEm × em + 0.5 em`, `right = width − 0.5 em`, `top = 1.5 em` (room for direct labels), `bottom = height − 2.5 em` (two lines of month axis).
  - `slotWidth(plot: Plot, count: number): number`; `slotCentre(plot: Plot, count: number, index: number): number`; `slotAt(x: number, plot: Plot, count: number): number` — clamped to `0 … count − 1`.
  - `barWidth(slot: number): number` — `slot − max(1, slot / 5)`.
  - `dodge(ys: readonly number[], gap: number): number[]` — label baselines moved apart: sorted top to bottom, each at least `gap` below the one above; returned in the input order.
- Produces, in `axis.ts`: `type MonthTick = { index: number; month: Month; showsMonth: boolean }` and `monthTicks(months: readonly Month[], narrow: boolean): MonthTick[]` — a tick at the first month and at each January (decision 11); `showsMonth` is `!narrow`; the first month's tick is left out when it is not a January and a January is among the next three months.
- Produces, in `series.ts`:
  - `runningAverage(values: readonly number[], over: number): (number | null)[]` — null before index `over − 1`, then the exact mean of the `over` values up to and including each.
  - `linePath(points: readonly ({ x: number; y: number } | null)[]): string` — `M x y` then `L x y`, each number rounded to one decimal and printed without trailing zeros, a null breaking the line (the next point starts a new `M`).

- [ ] **Step 1: Write the failing tests.**
  - `scale.test.ts`:
    - `domainOf takes in 0 and passes over nulls` — `domainOf([null, 120000, 341000])` is `[0, 341000]`; `domainOf([-12000, 450000])` is `[-12000, 450000]`; `domainOf([null])` is `[0, 0]`.
    - `round ticks are 1, 2 or 5 times a power of ten, four to six, with 0` — `roundTicks(0, 341000)` is `[0, 100000, 200000, 300000, 400000]`; `roundTicks(-12000, 450000)` is `[-200000, 0, 200000, 400000, 600000]`; `roundTicks(-45000, 45000)` is `[-50000, 0, 50000, 100000]`; `roundTicks(0, 0)` is `[0, 100, 200, 300]`; and for each of 200 pseudo-random pairs (a fixed seed, `min` in `[-500000, 0]`, `max` in `[0, 2000000]`) the result has 4 to 6 ticks, includes 0, starts at or below `min`, ends at or above `max`, and its step divided by its power of ten is 1, 2 or 5.
    - `the scale maps the domain onto the range, upside down for a chart` — `scaleLinear([0, 400000], [240, 0])(100000) === 180`; `scaleLinear([5, 5], [0, 1])` throws.
  - `layout.test.ts`:
    - `the plot leaves room for the labels` — `plotOf({ width: 600, height: 320, em: 16, yLabelEm: 3 })` is `{ left: 56, right: 592, top: 24, bottom: 280 }`.
    - `a slot is a month, and a point beyond either edge is the first or the last` — with that plot and 12 months: `slotWidth` is `(592 − 56) / 12` and `slotCentre(plot, 12, 0)` is `56 + 536 / 24`; `slotAt(0, plot, 12) === 0`, `slotAt(10000, plot, 12) === 11`, `slotAt(56 + 45, plot, 12) === 1`.
    - `a bar keeps a gap of at least a pixel` — `barWidth(22)` is 17.6 and `barWidth(2.7)` is 1.7, each within `1e-9`; for every slot from 2 to 60 in steps of 0.1, `slot − barWidth(slot) ≥ 1`.
    - `labels too close are moved apart, in the order given` — `dodge([100, 95], 12)` is `[107, 95]`; `dodge([10, 50], 12)` is `[10, 50]`.
  - `axis.test.ts`:
    - `the axis marks the first month and each January` — months `monthsBetween("2023-08", "2026-11")`, wide → indices `[0, 5, 17, 29]`, every `showsMonth` true, months `["2023-08", "2024-01", "2025-01", "2026-01"]`; narrow → the same indices, every `showsMonth` false.
    - `a first month just before a January is left out` — `monthsBetween("2023-11", "2024-03")` → one tick, index 2, `"2024-01"`; `monthsBetween("2023-09", "2024-03")` keeps index 0.
  - `series.test.ts`:
    - `the running average starts at the twelfth month` — values `100, 200, …, 1300` over 12 → indices 0–10 null, `[11] === 650`, `[12] === 750`; eleven values over 12 → all null.
    - `a line path rounds to a tenth and breaks at a gap` — `linePath([null, { x: 1, y: 2 }, { x: 12.34, y: 4.06 }])` is `"M1 2L12.3 4.1"`; `linePath([{ x: 0, y: 0 }, null, { x: 2, y: 2 }, { x: 3, y: 3 }])` is `"M0 0M2 2L3 3"`.
- [ ] **Step 2: Run `npm test`; they fail.**
- [ ] **Step 3: Implement** the four modules, pure, importing nothing from React or the DOM.
- [ ] **Step 4: `npm run typecheck && npm run lint && npm test` green.**
- [ ] **Step 5: Commit** `feat(client): the chart maths: scale, round ticks, month axis, slots and lines`.

### Task 3: The chart parts

**Files:**

- Create: `client/src/charts/chosen.ts`, `client/src/charts/chosen.test.ts`, `client/src/charts/Chart.tsx`, `client/src/charts/Marks.tsx`, `client/src/charts/Legend.tsx`, `client/src/charts/Charts.module.css`
- Modify: `client/src/ui/wide.ts` (add `useWidth`, sharing the content-box measurement with `useWide`), `client/src/copy.ts` (`chartCopy`), `client/src/copy.test.ts`

**Interfaces:**

- Consumes: Task 2's maths; `textWidth` (`client/src/ui/text-width.ts`, em at the body face) and `useFaces`; `formatWholeEuros`, `formatMonthShort`.
- Produces, in `chosen.ts`:
  - `chosenAfterKey(key: string, index: number, count: number): number | null` — `ArrowLeft` one back (not below 0), `ArrowRight` one on (not past `count − 1`), `Home` 0, `End` `count − 1`, any other key null.
  - `type ChartKept = { leaveOut: boolean; month: Month }` and `chartKeptOf(value: unknown, months: readonly Month[]): ChartKept | null` — `leaveOut` a boolean and `month` one of `months`; anything else null, so the screen opens afresh.
- Produces, in `wide.ts`: `useWidth(ref: RefObject<HTMLElement | null>): { width: number; em: number } | null` — the content-box width in px and the element's font size in px, kept up to date by a `ResizeObserver`; null until measured.
- Produces, in `Chart.tsx`:
  - `type Scales = { plot: Plot; count: number; x: (index: number) => number; slot: number; y: (cents: number) => number }`.
  - `Chart(props: { title: string; months: readonly Month[]; values: readonly (number | null)[]; height: number; narrow: boolean; chosen: number; onChoose: (index: number) => void; children: (scales: Scales) => ReactNode })` — measures its own width with `useWidth` and draws nothing until measured; the y domain is `domainOf(values)` widened to the ticks of `roundTicks`; `yLabelEm` is the widest tick label's `textWidth` × 0.75 (the `--text-xs` ratio), recomputed when `useFaces` changes. It draws, in order: the gridlines (hairlines at each tick, the one at 0 in ink-muted), the tick labels (`formatWholeEuros(tick, { symbol: true })`, right-aligned), the month axis (`monthTicks`; the short month on one line and the year under it, or the year alone), the children, and the chosen month's rule (a 1 px ink line at `x(chosen)` from top to bottom). The wrapper is a `div` with `tabIndex={0}`, `role="img"`, `aria-label={title}` and the focus ring; the `svg` inside is `aria-hidden="true"`, `width`/`height` the measured px with a matching `viewBox`. `onKeyDown` calls `chosenAfterKey` and, when not null, `preventDefault()` and `onChoose`; `onPointerMove` (mouse only) and `onPointerDown` (any pointer) choose `slotAt(event.clientX − its left edge, …)`.
- Produces, in `Marks.tsx` (each takes `scales: Scales`):
  - `Line({ values: readonly (number | null)[]; tone: "in" | "out"; faint?: boolean })` — `linePath`, 2 px with round joins and caps, or faint: 1 px at 35% opacity.
  - `Bars({ values: readonly number[]; tone: "in" })` — one `rect` per month, `barWidth(slot)` wide, centred on its slot, from 0 to the value (below 0 when negative).
  - `Rings({ points: readonly { index: number; value: number }[]; tone: "in" | "out" })` — a circle of radius 4 at each point, stroked in the tone's colour, filled with the panel colour.
  - `Reference({ value: number; label: string })` — a dashed hairline across the plot in ink, its label above its right end.
  - `DirectLabels({ labels: readonly { text: string; value: number; tone: "in" | "out" | "ink" }[] })` — each above the right end of its line, right-aligned to `plot.right`, baselines through `dodge` with a gap of 1.1 em, with a halo in the panel colour (`paint-order: stroke`).
- Produces, in `Legend.tsx`: `type LegendMark = "line-in" | "line-out" | "faint" | "bar-in" | "dashed" | "ring"` and `Legend({ items: readonly { mark: LegendMark; label: string }[] })` — a list above the chart, each a small inline `svg` swatch (`aria-hidden`) and its words.
- Produces, in `copy.ts`: `chartCopy = { lensName: (members: readonly string[]) => …, oneOff: "One-off", eachMonth: "Each month", nothingYet: (month: string) => …, currentLeftOut: (month: string) => … }` — `lensName(["mila"]) === "Mila"`, `lensName(["mila", "tom"]) === "Ours"` (through `copy.lensOurs`); `nothingYet("December") === "Nothing to chart yet: the first full month is December."`; `currentLeftOut("December") === "December so far is in neither the chart nor the table."`.
- `Charts.module.css`, in `@layer components`: `.frame` with `:focus-visible { outline: var(--focus-width) solid var(--color-focus); outline-offset: var(--focus-offset) }` and `touch-action: pan-y`; `.grid` (`stroke: var(--color-rule)`, 1 px), `.zero` (`stroke: var(--color-ink-muted)`), `.label` (`fill: var(--color-ink-muted); font-size: var(--text-xs)`), `.in`/`.out` (stroke or fill `var(--color-in)`/`var(--color-out)`), `.line` (2 px, `stroke-linejoin: round; stroke-linecap: round; fill: none`), `.faint` (1 px, `opacity: 0.35`), `.ring` (`fill: var(--color-panel)`, 1.5 px), `.dashed` (`stroke: var(--color-ink); stroke-dasharray: 4 3`, 1 px), `.chosen` (`stroke: var(--color-ink)`, 1 px), `.halo` (`stroke: var(--color-panel); stroke-width: 3px; paint-order: stroke`), and the legend's row (wrapping, `--text-xs`, muted ink).

- [ ] **Step 1: Write the failing tests.**
  - `chosen.test.ts`:
    - `the arrows move a month, and Home and End go to the ends` — `chosenAfterKey("ArrowLeft", 5, 40) === 4`, `("ArrowLeft", 0, 40) === 0`, `("ArrowRight", 39, 40) === 39`, `("Home", 17, 40) === 0`, `("End", 0, 40) === 39`, `("Enter", 3, 40) === null`.
    - `what was kept is used only while its month is shown` — months `monthsBetween("2025-01", "2026-11")`: `{ leaveOut: true, month: "2026-03" }` round-trips; `month: "2026-12"` and `month: "2024-12"` (neither among the months), `month: null`, `leaveOut: "yes"`, `null` and `"x"` each give null.
  - `copy.test.ts`: the three `chartCopy` strings above, exactly.
- [ ] **Step 2: Run `npm test`; they fail.**
- [ ] **Step 3: Implement** `chosen.ts`, `useWidth`, `chartCopy`, the components and the CSS module. No component uses the `style` prop.
- [ ] **Step 4: `npm run typecheck && npm run lint && npm test` green; `npm run build:client` bundles with no warning.**
- [ ] **Step 5: Commit** `feat(client): the chart parts, our own SVG: axis, lines, bars, rings and the chosen month`.

### Task 4: What the wall chart shows

**Files:**

- Create: `client/src/wall-chart/wall.ts`, `client/src/wall-chart/wall.test.ts`
- Modify: `client/src/copy.ts` (`wallCopy`, `labels.wallChart`), `client/src/copy.test.ts`

**Interfaces:**

- Consumes: Task 1's `Monthly`, `MonthSums`, `CountedRow`; Task 2's `runningAverage`; `TotalsKept`, `totalsKeptOf`.
- Produces, in `wall.ts`:
  - `AVERAGE_OVER = 12`.
  - `type WallMonth = { month: Month; cameIn: number; wentOut: number }` and `wallMonths(monthly: Monthly): WallMonth[]` — `cameIn = income + moneyIn`, `wentOut = spending + moneyOut`.
  - `type WallSeries = { cameIn: (number | null)[]; wentOut: (number | null)[] } | null` and `wallAverages(months: readonly WallMonth[]): WallSeries` — null with fewer than `AVERAGE_OVER` months, else `runningAverage` of each.
  - `type Finding = { averaged: boolean; more: "in" | "out"; since: Month | null }` and `wallFinding(months: readonly WallMonth[], averages: WallSeries): Finding` — over the averages when there are some, else over the months. `more` is `"in"` when the latest Came in is at least the latest Went out; walking back from the latest while the same holds (`in`: Came in ≥ Went out; `out`: Went out > Came in) and the value is not null, `since` is the first month of that run, or null when the run reaches the first month with a value. Throws on no months.
  - `type WallOneOff = { index: number; line: "in" | "out"; name: string | null; cents: number }` and `wallOneOffs(oneOffs: readonly CountedRow[], months: readonly Month[]): WallOneOff[]` — uncategorised (`group === null`) left out; `income` and `between-us` in are `"in"`, the spending groups and `between-us` out `"out"`; `name` is `oneOff.note`, else `counterparty_name`, else null; `cents` the amount's size; ordered by `index`, then largest first.
  - `readoutOneOffs(oneOffs: readonly WallOneOff[], index: number): { shown: WallOneOff[]; more: number }` — the month's, at most three.
  - `type WallYear = { year: string; first: Month; last: Month; count: number; cameIn: number; wentOut: number; kept: number; keptPerMonth: number; soFar: boolean }` (`keptPerMonth` exact, unrounded) and `wallYears(months: readonly WallMonth[], current: Month): WallYear[]` — per calendar year, oldest first; `soFar` when the year is `current`'s. `wallAll(months: readonly WallMonth[]): Omit<WallYear, "year" | "first" | "last" | "soFar">`.
  - `totalsForYear(year: string, latest: Month, wide: boolean, leaveOut: boolean): TotalsKept` — `end` is `${year}-12`, or `latest` when that is later; `month` null when wide, else `end` (decision 8).
  - `wallKey(lensKey: string): string` — `money.wall-chart.<lens key>`.
- Produces, in `copy.ts`: `labels.wallChart: "Wall chart"`, and `wallCopy`:
  - `title: "Wall chart"`, `cameIn: "Came in"`, `wentOut: "Went out"`, `kept: "Kept"`, `twelveMonths: "12 months, a month"`, `thisMonth: "This month"`;
  - `finding(averaged: boolean, more: "in" | "out", since: string | null)`: "Averaged over 12 months, more has come in than gone out since March 2025.", "Averaged over 12 months, more has gone out than come in since March 2025.", "Averaged over 12 months, more has come in than gone out in every month shown.", and without averages "More has come in than gone out since March 2025." (decision 2);
  - `explain(lens: string, from: string, to: string)`: "Ours, Aug 2023 to Nov 2026, in euros. The lines are the average of the 12 months up to each month; each month on its own is the faint line behind. Came in is income and money in from our other lenses; went out is spending and money out to them.";
  - `explainShort(lens: string, from: string, to: string, months: number)`: "Ours, Aug 2023 to Feb 2024, in euros. Twelve months are needed for the average; this lens has 7. Came in is income and money in from our other lenses; went out is spending and money out to them." (`formatCount`);
  - `oneOff(name: string | null, amount: string)`: "One-off: New washing machine, €890" or "One-off: €890"; `more(n)`: "and 2 more";
  - table: `year: "Year"`, `months: "Months"`, `keptPerMonth: "Kept per month"`, `all: "All"`, `wholeYear: "12"`, `inTotals: ", in Totals"` (hidden after a year's name, as `totalsCopy.onItsOwn` is).

- [ ] **Step 1: Write the failing tests** in `wall.test.ts` (months from `monthsBetween`, sums built by hand) and `copy.test.ts`:
  - `came in is income and money in from the other lenses; went out is spending and money out` — one `MonthSums` `{ income: 300000, spending: 210000, moneyIn: 20000, moneyOut: 5000 }` → `{ cameIn: 320000, wentOut: 215000 }`.
  - `the averages start at the twelfth month, and fewer than twelve have none` — 11 months → `wallAverages` null; 12 months → each series 11 nulls then one value; 13 months of Came in `100 … 1300` → `cameIn[12] === 750`.
  - `the finding is the run of months up to the latest` — without averages, Came in `[5, 5, 1, 6, 6, 6]`, Went out `[4, 4, 4, 3, 3, 3]` over Jan–Jun 2025 → `{ averaged: false, more: "in", since: "2025-04" }`; Came in `[5, 1, 1]`, Went out `[4, 4, 4]` → `{ more: "out", since: "2025-02" }`; equal at the latest → `"in"`; with averages, series `[null, null, 5, 1, 6, 6]` / `[null, null, 4, 4, 3, 3]` → `since: "2025-05"`, and `[null, 5, 6]` / `[null, 4, 4]` → `since: null`; exactly 12 months → `averaged: true`, `since: null`.
  - `a one-off is on the line its money is in, and uncategorised is on none` — counted one-offs in groceries (−89000, note "New washing machine"), salary (+50000, no note, counterparty "Example Employer"), between-us out, and uncategorised → three `WallOneOff`s, lines `out`, `in`, `out`, names `"New washing machine"`, `"Example Employer"` and null (the between-us row has no note and no counterparty name); `readoutOneOffs` over five one-offs in one month → `shown.length === 3`, `more === 2`, the largest first.
  - `the years: a part year names its months, the current one is so far, and All counts every month` — months Aug 2023–Nov 2026, current `"2026-12"` → years 2023 (`count: 5`, `first: "2023-08"`, `last: "2023-12"`), 2024 and 2025 (`count: 12`), 2026 (`count: 11`, `soFar: true`); Kept is Came in less Went out and `keptPerMonth` is `kept / count`; `wallAll(...).count === 40`.
  - `a year's key opens Totals on that year, as Totals can keep it` — `totalsForYear("2025", "2026-11", true, true)` is `{ end: "2025-12", month: null, leaveOut: true }`; `("2026", "2026-11", false, false)` is `{ end: "2026-11", month: "2026-11", leaveOut: false }`; `("2023", "2026-11", true, false)` with the lens's earliest `"2023-08"`; each passes `totalsKeptOf(value, "2026-11", "2023-08")` and comes back deep-equal.
  - `copy.test.ts`: every sentence above, exactly, through `wallCopy.finding(…, formatMonthLong("2025-03"))`, `explain("Ours", "Aug 2023", "Nov 2026")`, `explainShort("Ours", "Aug 2023", "Feb 2024", 7)`, `oneOff("New washing machine", "€890")`, `oneOff(null, "€890")`, `more(2) === "and 2 more"`.
- [ ] **Step 2: Run `npm test`; they fail.**
- [ ] **Step 3: Implement** `wall.ts` and the copy.
- [ ] **Step 4: `npm run typecheck && npm test` green.**
- [ ] **Step 5: Commit** `feat(client): what the wall chart shows: running averages, its finding and its years`.

### Task 5: The Wall chart screen

**Files:**

- Create: `client/src/wall-chart/WallChart.tsx`, `client/src/wall-chart/WallChart.module.css`, `client/src/ui/OneOffSwitch.tsx`
- Modify: `client/src/router.ts`, `client/src/router.test.ts`, `client/src/app/App.tsx` (`SCREENS`), `client/src/app/Menu.tsx` (`SCREENS`, its header comment's count), `client/src/totals/Totals.tsx` (its checkbox becomes `OneOffSwitch`)
- Modify: `docs/app.md` (Screens: the count and list of screens, a **Wall chart** bullet after Totals; the router bullet; the shell's "menu of the five screens")

**Interfaces:**

- Consumes: Tasks 1–4; `rowsOf`, `earliestMonth`, `lastComplete`, `todayOf`, `useWide`, `leavesOutOneOffs`, `totalsKey`, `oneOffCopy`, `totalsCopy.empty`, `totalsCopy.uncategorisedNote`, `totalsCopy.otherCurrencies`, `totalsCopy.span`, `totalsCopy.soFar`.
- Produces:
  - `Place`'s plain screens gain `"wall-chart"` beside `"totals"`; `placeOf` reads `/wall-chart` (anything after it is passed over, as for `/totals`); `urlOf` writes `/wall-chart` through its default. The app's `SCREENS` map (a `Record<Screen, …>`) and the menu's list gain it. Task 7 adds `"income"` the same way.
  - `labels.wallChart` in the menu after Totals.
  - `OneOffSwitch({ on: boolean; onChange: (on: boolean) => void })` — the checkbox "Leave out one-offs" in the controls' checkbox style, as Totals draws it today; Totals uses it with no change in behaviour.
  - `WallChart(props: ScreenProps)`.
- Behaviour, `WallChart.tsx`, following `Totals.tsx`'s shape (today read once; `screenRef` measured with `useWide(screenRef, 52)`; nothing drawn until measured):
  - `months = earliest === null ? [] : monthsBetween(earliest, latest)`; no rows → `totalsCopy.empty`; rows but no months → `chartCopy.nothingYet(formatMonthName(current))`, no chart.
  - Kept: `chartKeptOf(memory.recall(wallKey(lens.key)), months)` read once; `leaveOut` (default false) and `chosen` (default the last index); an effect keeps `{ leaveOut, month: months[chosen] }`.
  - `inForce = leavesOutOneOffs(leaveOut, rows)`; `monthly = monthlySums({ rows, categories, months, leaveOutOneOffs: inForce })`; then `wallMonths`, `wallAverages`, `wallFinding`, `wallOneOffs(monthly.oneOffs, months)`.
  - From the top: `<h1>` "Wall chart"; the finding as the lead line (`wallCopy.finding(…, formatMonthLong(since))`); the muted line (`explain` or `explainShort`, with `chartCopy.lensName(lens.members)`, `formatMonth(first)`, `formatMonth(last)`); `OneOffSwitch` when a row has a mark; the `Legend` (Came in `line-in`, Went out `line-out`, Each month `faint` only with averages, One-off `ring` only when rings are drawn); the `Chart` titled by the finding, values every monthly and averaged value, height 320 or 240: with averages, the two faint monthly lines, then the two averaged lines; without, the monthly lines at full weight; `Rings` on the monthly point of each one-off's month and line, only when `!inForce`; `DirectLabels` "Came in" and "Went out" at the last values drawn at full weight.
  - The readout under the chart, `aria-live="polite"`: the chosen month (`formatMonthLong`), a small table with the columns `wallCopy.twelveMonths` and `wallCopy.thisMonth` and the rows Came in, Went out, Kept (whole euros; `–` in the first column before the twelfth month); then, when `!inForce`, `readoutOneOffs`' lines and `more`.
  - Under the chart: `totalsCopy.uncategorisedNote` when `monthly.hasUncategorised`, `totalsCopy.otherCurrencies(n)` when any.
  - The table: Year, Months, Came in, Went out, Kept, Kept per month on a laptop; Year, Came in, Went out, Kept on a phone; a row per `wallYears`, then All (`wallAll`), whole euros, `−` for negative Kept. A year's name is a button: `memory.keep(totalsKey(lens.key), totalsForYear(year, latest, wide, inForce))`, then `navigate({ screen: "totals" }, { inPage: true })`; its hidden words `wallCopy.inTotals`. The current year's Months reads e.g. "Jan – Nov" with "so far" under it, as Totals' headers do.
  - Under the table: `chartCopy.currentLeftOut(formatMonthName(current))`; then, when `monthly.oneOffs.length > 0`, `oneOffCopy.leavingOut(n)` when `inForce`, else `oneOffCopy.holds(n)`.
  - `WallChart.module.css` takes the lead, hint, panel and table styles in Totals' manner (`composes` from `../totals/Totals.module.css` where a class is the same); the chart sits on a panel.

- [ ] **Step 1: Write the failing test** in `router.test.ts`: `the wall chart has its own address, and nothing after it` — `at("/wall-chart")` and `at("/wall-chart/2025")` are `{ screen: "wall-chart" }`; `urlOf({ screen: "wall-chart" }) === "/wall-chart"`; `placeOfScreen("wall-chart")` is `{ screen: "wall-chart" }`; `at("/wall")` is the inbox.
- [ ] **Step 2: Run `npm test`; it fails.**
- [ ] **Step 3: Implement** the router, `OneOffSwitch` (Totals switched to it), the screen, its CSS, and the menu and app entries.
- [ ] **Step 4: `npm run typecheck && npm run lint && npm test` green; `npm run build:client` bundles.**
- [ ] **Step 5: Docs, in `docs/app.md`.** Screens: "There are seven, at … `/wall-chart` …", "The first six are reached from the menu", and the screens that show the lens gain the Wall chart. A **Wall chart** bullet after Totals, in that bullet's voice, condensing the spec's "What both charts count" and "Wall chart" sections and decisions 1–3, 6, 8 and 9 above. The router bullet lists `/wall-chart`; the shell's menu bullet counts the screens.
- [ ] **Step 6: Commit** `feat(client): the wall chart`.

### Task 6: What the income chart shows

**Files:**

- Create: `client/src/income/income.ts`, `client/src/income/income.test.ts`
- Modify: `client/src/copy.ts` (`incomeCopy`, `labels.income`), `client/src/copy.test.ts`

**Interfaces:**

- Consumes: Task 1's `Monthly`, `CountedRow`; `groupsOf` (`client/src/categories/totals.ts`); `viewForCell`; `query`, `SORTS`; `Household`; `monthBounds`.
- Produces, in `income.ts`:
  - `type IncomeMonth = { month: Month; cents: number; oneOff: boolean }` and `incomeMonths(monthly: Monthly): IncomeMonth[]` — `cents` is `income`; `oneOff` when an `income` one-off of the month is among `monthly.oneOffs`.
  - `incomeOneOffs(monthly: Monthly): number` — the one-offs in the `income` group (decision 5).
  - `averageOf(months: readonly IncomeMonth[]): number` — exact; throws on none.
  - `type IncomeKind = "steady" | "flexible" | "too-few"` and `incomeKind(cents: readonly number[]): IncomeKind` — over the last twelve (all when fewer); `"too-few"` below three; else decision 4.
  - `lowestMonth(months: readonly IncomeMonth[]): IncomeMonth` and `highestMonth(…)` — the least (greatest), the latest on a tie; throw on none.
  - `incomeCategories(categories: readonly Category[]): string[]` — the ids of the `income` group's categories in use.
  - `paymentsView(categories: readonly string[], month: Month, leaveOut: boolean): View` — `viewForCell({ categories, direction: null }, from, to, leaveOut)` with the month's bounds.
  - `paymentsIn(rows: readonly Row[], view: View, household: Household): number` — `query(rows, view.filters, SORTS["date-desc"], household).length`, so it counts what Transactions will show.
  - `type IncomeYear = { year: string; cells: (IncomeMonth | null)[]; average: number; soFar: boolean; lowest: IncomeMonth; highest: IncomeMonth }` (`cells` Jan–Dec, null before the history and after the last complete month) and `incomeYears(months: readonly IncomeMonth[], current: Month): IncomeYear[]`, oldest first.
  - `calendarAverages(months: readonly IncomeMonth[]): (number | null)[]` — twelve, Jan–Dec, each the mean of that calendar month over the months shown, null when none is shown.
  - `incomeKey(lensKey: string): string` — `money.income.<lens key>`.
- Produces, in `copy.ts`: `labels.income: "Income"`, and `incomeCopy`:
  - `title: "Income"`; `lead(amount, months)`: "Income averaged €3,410 a month over 40 months." ("over 1 month." for one); `lowestLine(amount, month)`: "Lowest: €2,150 in August 2025.";
  - `explain(lens, from, to)`: "Mila, Aug 2023 to Nov 2026: the Income group, per calendar month, in euros."; `steady: "The same most months, so no lowest month is drawn."`;
  - `average(amount)`: "Average €3,410"; `lowest(amount)`: "Lowest €2,150"; legend `income: "Income"`, `averageMark: "Average"`, `lowestMark: "Lowest"`;
  - `payments(amount, n)`: "€2,150 in 3 payments.", "€2,150 in 1 payment."; `noPayments: "No payments."`; `show(n)`: "Show its 3 payments", "Show its payment";
  - `cell(month, amount)`: "August 2025: €2,150. Show its payments."; `oneOffIncluded: "one-off included"`;
  - table: `year: "Year"`, `averageHead: "Average"`, `lowestHead: "Lowest"`, `highestHead: "Highest"`.

- [ ] **Step 1: Write the failing tests** in `income.test.ts` and `copy.test.ts`:
  - `a salary with holiday pay and a bonus month is steady` — ten months of 300000, May 576000, December 418000 → `"steady"`.
  - `a freelance income is flexible` — `[210000, 380000, 290000, 450000, 330000, 215000, 400000, 360000, 250000, 300000, 420000, 280000]` → `"flexible"`.
  - `only the last twelve months decide` — twelve freelance months followed by twelve of 300000 → `"steady"`; twelve of 300000 followed by the twelve freelance → `"flexible"`.
  - `three quarters is enough, and 5% is within` — six of 300000 and two of 100000 → `"steady"`; `[300000, 300000, 315000]` → `"steady"`; `[300000, 300000, 315001, 100000]`→ `"flexible"` (median 300000, two of four within).
  - `with fewer than three months it is neither, and no income at all is steady` — `[300000, 120000]` → `"too-few"`; twelve zeros → `"steady"`.
  - `the lowest month is the latest of a tie, and a month at €0 counts` — `[300000, 0, 215000, 0, 400000]` over Jan–May 2025 → `lowestMonth` is `{ month: "2025-04", cents: 0 }`; `highestMonth` is May; a month of −12000 is lower than one of 0.
  - `the average is over every month shown` — `averageOf` of 300000, 0, 300000 → 200000.
  - `a month's payments are what Transactions would show` — rows of salary (EUR) and a salary-categorised bonus in GBP in August 2025, salary in July, rent in August, and a marked salary row in August (with a household of no accounts, as `transactions/query.test.ts` builds one) → `paymentsIn(rows, paymentsView(["salary"], "2025-08", false), household)` is 3, with `true` it is 2; the view's filters are `categories: ["salary"]`, `from: "2025-08-01"`, `to: "2025-08-31"`, `oneOffs: "without"` when true.
  - `an income one-off marks its month, and only income one-offs are counted` — counted one-offs in salary (August) and groceries (August) → August's `oneOff` true, `incomeOneOffs === 1`.
  - `the years table: dashes outside the history, so far for this year, and an average per calendar month` — months Aug 2023–Nov 2026, current `"2026-12"` → four years; 2023's `cells` null for Jan–Jul; 2026's null for December and `soFar: true`; `calendarAverages(...)[7]` (August) is the mean of the four Augusts, `[11]` (December) the mean of three.
  - `copy.test.ts`: every sentence above, exactly, through `formatWholeEuros(341000, { symbol: true })`, `formatMonthLong("2025-08")`, and `lead("€3,410", 1) === "Income averaged €3,410 a month over 1 month."`.
- [ ] **Step 2: Run `npm test`; they fail.**
- [ ] **Step 3: Implement** `income.ts` and the copy.
- [ ] **Step 4: `npm run typecheck && npm test` green.**
- [ ] **Step 5: Commit** `feat(client): what the income chart shows: average, steady or flexible, and the lowest month`.

### Task 7: The Income screen

**Files:**

- Create: `client/src/income/Income.tsx`, `client/src/income/Income.module.css`
- Modify: `client/src/router.ts`, `client/src/router.test.ts`, `client/src/app/App.tsx`, `client/src/app/Menu.tsx`
- Modify: `docs/app.md` (Screens: the count, the list, an **Income** bullet after the Wall chart; the router bullet; the shell's menu bullet)

**Interfaces:**

- Consumes: Tasks 1–3 and 6, `OneOffSwitch` (Task 5), `householdOf`, `keptForCell`, `viewKey`, `openingAccounts`, `defaultAccountOf`.
- Produces: `Place` gains `"income"`; `/income` in the router; `labels.income` in the menu after Wall chart; `Income(props: ScreenProps)`.
- Behaviour, as the Wall chart's screen for the months, the empty and nothing-yet lines, the kept value (under `incomeKey`), the switch and the notes under the chart; then:
  - `inForce = leavesOutOneOffs(leaveOut, rows)`; `months = incomeMonths(monthlySums({ …, leaveOutOneOffs: inForce }))`; `kind = incomeKind(months.map((m) => m.cents))`; `average = averageOf(months)`; `lowest = lowestMonth(months)`.
  - From the top: `<h1>` "Income"; the lead `incomeCopy.lead(formatWholeEuros(average, { symbol: true }), months.length)`; only when `kind === "flexible"`, the line `lowestLine(…, formatMonthLong(lowest.month))`; the muted line `explain(chartCopy.lensName(lens.members), …)`, followed by `steady` when `kind === "steady"`; the switch; the `Legend` (Income `bar-in`, Average `dashed`, Lowest `dashed` when flexible, One-off `ring` when rings are drawn); the `Chart` titled by the lead, values every month's cents: `Bars`, `Reference` at the average labelled `incomeCopy.average(…)`, and when flexible `Reference` at the lowest labelled `incomeCopy.lowest(…)`; `Rings` at the top of each month with `oneOff`, only when `!inForce`.
  - The readout, `aria-live="polite"`: `formatMonthLong(chosen)`; `payments(formatWholeEuros(cents, { symbol: true }), n)` with `n = paymentsIn(rows, paymentsView(incomeCategories(categories), month, inForce), household)`, or `noPayments` when `n === 0`; then, when `n > 0`, a button `show(n)` that opens the month's payments.
  - Opening a month's payments (the readout's key, a cell, a phone's lowest): `memory.keep(viewKey(lens.key), keptForCell(paymentsView(…), opening))`, then `navigate({ screen: "transactions", rule: null }, { inPage: true })`, as Totals' cells do.
  - The table on a laptop: a row per `incomeYears`, the year (with "so far" under it for the current year), Jan to Dec, Average; a foot row Average with `calendarAverages` and the overall average. A month with payments is a button named `cell(formatMonthLong(month), formatWholeEuros(cents, { symbol: true }))` showing whole euros; with `oneOff` and the switch off, a small ring (an inline `svg`, `aria-hidden`) by the amount and `oneOffIncluded` visually hidden; a month with none is plain `0`; a cell outside the history `–`. On a phone: Year, Lowest, Average, Highest, the lowest a button to its month, named the same way.
  - Under the table: `chartCopy.currentLeftOut(…)`; then, when `incomeOneOffs(monthly) > 0`, `leavingOut(n)` when `inForce`, else `holds(n)`.

- [ ] **Step 1: Write the failing test** in `router.test.ts`: `income has its own address` — `at("/income")` and `at("/income/2025-08")` are `{ screen: "income" }`; `urlOf({ screen: "income" }) === "/income"`; `at("/incomes")` is the inbox.
- [ ] **Step 2: Run `npm test`; it fails.**
- [ ] **Step 3: Implement** the router, the screen, its CSS, and the menu and app entries.
- [ ] **Step 4: `npm run typecheck && npm run lint && npm test` green; `npm run build:client` bundles.**
- [ ] **Step 5: Docs, in `docs/app.md`.** Screens: eight, `/income`, the first seven in the menu, Income among the screens that show the lens; an **Income** bullet after the Wall chart, condensing the spec's "Income" section and decisions 4, 5, 7 and 10, and saying that Ours shows its own income group until a partner's private accounts can be read (F2); the router bullet lists `/income`.
- [ ] **Step 6: Commit** `feat(client): income over time`.

### Task 8: The durable docs, and a look in the browser

**Files:**

- Modify: `docs/app.md` (the status paragraph; The client's React bullet; read both new bullets against the spec once more), `docs/visual-design.md` (Charts), `docs/architecture.md` (status, the 5d entry), `docs/user-stories.md` (under D10), `docs/specs/2026-12-15-wall-chart-and-income.md` (a closing section only)

**Interfaces:**

- Consumes: everything above.

- [ ] **Step 1: Look in the browser.** `npm run dev` in the background; log in with a fixture login from `docs/app.md`. On each lens, at a laptop width and at 360 px and 320 px:
  - Wall chart: the menu has Wall chart and Income after Totals; the finding reads as the spec's sentences; the faint lines sit behind the averages; Tab reaches the chart and shows the focus ring; ← → Home End move the rule and the readout, and the page does not scroll; hovering and tapping choose a month; the switch shows on the shared lens (which has the fixture one-offs), rings show with it off and vanish with it on, the readout names the one-offs and the line under the table counts them; a year's key opens Totals on that year with the switch as it was, and Back returns with the chosen month and the switch; a reload has both afresh.
  - Income: the salaried person's lens reads steady (no Lowest line, no low line, the muted line's added sentence); the shared lens's own income group draws its low line if flexible; Show its n payments opens Transactions with exactly n rows, and with the switch on the "One-offs left out" chip; every cell opens its month; a phone's table is Year, Lowest, Average, Highest.
  - Both: no console warning from React; both themes; the bars keep their gaps at 320 px. Stop the dev server you started.
    Fix what this finds in the task's own code, with a test where the fix is in a pure function, and commit each fix as `fix(client): …`.
- [ ] **Step 2: Docs.**
  - `docs/app.md`: the status paragraph says looking back's one-offs, wall chart and income over time are built; The client's React bullet replaces "Libraries for charts are chosen with the screens that need them" with what was chosen: no library, the client's own SVG parts in `client/src/charts/` (a linear scale with round ticks, a month axis, lines, bars, rings, reference lines, direct labels, a legend and the chosen month), because bars and lines on one axis over a few hundred months need nothing more and the parts follow the tokens, the table under every chart and the keyboard.
  - `docs/visual-design.md`, Charts, with what this settled: the running average of twelve months at 2 px over the faint line of each month on its own (1 px at 35%), and the monthly lines at full weight when there are fewer than twelve; the chosen month (one focusable chart, ← → Home End, hover and tap, a 1 px ink rule, the readout under the chart as text, `aria-live`); a one-off as a ring in the line's or bar's colour on the panel, only while the switch is off; dashed ink hairlines for an average and a lowest, labelled at their right end; round ticks of 1, 2 or 5 × 10ⁿ, four to six with 0, whole euros, hairline gridlines; the month axis (decision 11); direct labels (decision 12); heights 320 px and 240 px, the width measured; positions as SVG attributes and every colour from a class, under the Content Security Policy.
  - `docs/architecture.md`: the status paragraph and the 5d entry say the wall chart (D3) and income over time (D10) are built ([their spec](specs/2026-12-15-wall-chart-and-income.md)), each with its own one-offs switch, and that income per person across the household waits on F2.
  - `docs/user-stories.md`, under D10: one line saying that "for each person" across the household, Ours showing both people's income and the low line when either income is flexible, waits on reading a partner's private accounts at arm's length (F2); until then each lens shows its own income group.
  - The spec gets a closing section "What moved while building": the decisions 1–12 above, `countedRows` as the one loop (and `monthlySums`), `OneOffSwitch` shared with Totals, and anything Step 1 changed, or "Nothing else moved".
- [ ] **Step 3: `npm run typecheck && npm run lint && npm run format:check && npm test` green. Commit** `docs: the wall chart and income over time are built`.
