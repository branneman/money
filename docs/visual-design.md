# Visual design

What Money looks like and how it talks: its character, voice, numbers, mark, colours, type, density, shape, motion and charts, and what it never does. Every screen is designed on these foundations, and when one of them turns out wrong it is changed here first. The rules the design serves are in [ux-principles.md](ux-principles.md); how the client is built is in [app.md](app.md).

The look is the **Braun calculator** (the ET66 and its kin), chosen by the household from six mood boards drawn outside this repository: warm greys, round keys, a charcoal body, and one yellow key that gives you the answer. The density comes from a network dashboard the household likes: many rows, thin rules, colour kept for meaning. The decision and its history are in [the visual identity's spec](specs/2026-12-07-visual-identity.md).

## Character

Money is a calm, older person with grey hair and natural authority. Honest and soft-spoken: they show the facts as they are, in a mild tone. In a room of loud people they are listened to when they speak, and they do not speak often. They report without judging, and when asked to judge, they can. The Braun calculator is the same person as an object: quiet, exact, well made, and with one key that gives you the answer.

## Voice

- **Speaks when spoken to.** Nothing unprompted: no tips, no commentary, no badges but counts of things that need a hand. This is principle 6, with its reason.
- **Facts first, in few words.** A number and what it refers to. No adjectives, no exclamation marks, no praise, no blame. Authority comes from precision, such as saying as of when (principle 15), never from emphasis.
- **Mild.** Being over a budget is a fact stated plainly, in ink: "Groceries: 84 over, 6 days left."
- **Judges only when asked**, and then against the household's own past (principle 18), never against others: "Higher than 10 of the last 12 periods, mostly eating out."
- **Says only what is true.** A line that could be read two ways is reworded until it cannot: the inbox says "most set by hand" only when more than half were, and when skipped transactions still wait it says so, rather than "nothing left".
- **A save that did not happen opens with "Not saved"**, then the reason after a colon where there is one, then what to do where there is something to do: "Not saved: the other person saved first.", "Not saved. Reload the page and try again."

| Situation      | Not                                | Money says                                                             |
| -------------- | ---------------------------------- | ---------------------------------------------------------------------- |
| Over budget    | "Oops! You overspent on groceries" | "Groceries: 84 over, 6 days left."                                     |
| Inbox empty    | "🎉 All caught up!"                | "Nothing left to categorise."                                          |
| A good period  | "Great job saving!"                | "Kept €1,240 this period, 21% of income."                              |
| Missing data   | "Error: data missing!"             | "October is incomplete: the card account has no data before the 12th." |
| A failed save  | "Something went wrong :("          | "Not saved: the rule changed in another window. Reload to see it."     |
| Asked to judge | —                                  | "Higher than 10 of the last 12 periods, mostly eating out."            |

Every word the app shows is in `client/src/copy.ts`, written in this voice. `copy.test.ts` refuses an exclamation mark, an emoji and a few American spellings in any of its strings.

## Language and numbers

- **British English, everywhere**, the interface included (principle 11). Spelling is British ("categorise", "colour", "cancelled", "totalling"). The page is `<html lang="en-GB">`, and its title is the name, Money.
- **One locale, `LOCALE` in `client/src/format.ts`**, which is `en-GB`. Every amount, count and date goes through that module, and every collator that sorts names for the eye takes the same locale, so sorting moves with the number format.
- **Amounts in the British form:** `€1,240.50`, through `formatAmount`. The euro sign goes on a figure that stands alone (a total, a budget, a key figure, headroom, the inbox card's amount), and not on every row of a table or list, where the column or the screen carries it. A shared column (`formatColumnAmount`) leaves out the euro sign only: an amount in another currency keeps its symbol, so `+$12.00` never reads as euros.
- **Signs:** a true minus sign, U+2212 (`−84.20`, `−€84.20`), where both directions can appear; no sign where everything shown is spending ("84 over"). A plus sign only where income and spending share a column.
- **Counts** are grouped in thousands, through `formatCount`: "1,240 left".
- **Dates and times:** `24 Nov 2026` (`formatDate`); `24 Nov` in a list where the year is this year, and the full date otherwise (`formatShortDate`); `Nov 2026` for a month (`formatMonth`); 24-hour times on the reader's own clock, `24 Nov 2026, 03:10` (`formatDateTime`). Month names are the module's own, so no version of the browser's date library can print "Sept". A form with the weekday, `Mon 24 Nov`, is the one to use where a screen needs it; none does yet, and `format.ts` has no function for it.
- **Typing an amount:** both habits are read, and the British form is shown back. One separator followed by one or two digits is the decimal mark, so `12.50` and `12,50` are both twelve fifty; a separator followed by three digits groups thousands, so `1,240` and `1.240` are both one thousand two hundred and forty, and `0,500` is five hundred. Grouping with both separators, or grouping and a decimal mark that are the same character, is not an amount. A rule's amount field is hinted "In euros, like 12.50."; an amount that cannot be read is answered "Not an amount. Type it like 12.50."; and a filter's chip shows back what it understood, as `€12.50`.

## The mark

The ET66's equals key: a round key in the signal yellow with a dark `=` on it, two bars about 44% of the key's width, a bar's height apart. Beside it the wordmark, **Money**, in Hanken Grotesk at weight 700. The name is settled: `Money`, and it is `copy.name`.

- **Favicon** (`client/src/icon.svg`): the yellow round key with the `=`, nothing behind it.
- **Top bar** (`client/src/shell/Mark.tsx`): the same drawing, 1 rem across, before the wordmark. It is hidden from screen readers; the wordmark is read.
- **Android launcher icon** ([android.md](android.md)): the yellow key and its `=` alone (the foreground layer), filling the adaptive icon's safe zone, on a transparent background layer, so the home screen shows right up to the key's edge; the monochrome layer is the key's outline and the `=`.

The key is drawn in three places, the SVG, the component and the Android vector, and nothing keeps them in step but this description: a change to one is made to all three.

## Colour

Every colour has one job. Neutrals are warm greys, in light and in dark; colour is kept for meaning. Each job is a semantic token in `client/src/styles/tokens.css`, named for the job and never for the colour, over a primitive layer of raw values (`--stone-*`, `--amber-500`, `--blue-*`, `--orange-*`). A component uses the semantic layer only.

| Job                     | Token                                                  | Light                                     | Dark                                      | Where                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------ | ----------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ground                  | `--color-ground`                                       | `#E9E7E2`                                 | `#1C1C1B`                                 | The page.                                                                                                                                                                                     |
| Panel                   | `--color-panel`                                        | `#F6F5F2`                                 | `#262624`                                 | What sits on the page: a list, a table, a card, a sheet. Also a key's fill.                                                                                                                   |
| Ink                     | `--color-ink`, `--color-focus`                         | `#1E1E1E`                                 | `#ECEBE7`                                 | Text, the focus ring, and a key that is down.                                                                                                                                                 |
| Muted ink               | `--color-ink-muted`                                    | `#56544F`                                 | `#A8A59E`                                 | Secondary text: dates, descriptions, labels.                                                                                                                                                  |
| Rule                    | `--color-rule`                                         | `#DEDBD4`                                 | `#33322F`                                 | Lines between rows.                                                                                                                                                                           |
| Key edge                | `--color-key-edge`                                     | `#C4C0B7`                                 | `#45443F`                                 | The soft edge of a key or a select, which its label already identifies.                                                                                                                       |
| Field edge              | `--color-field-edge`                                   | `#858076`                                 | `#7F7B72`                                 | The edge of a text field, which nothing else marks.                                                                                                                                           |
| Bar                     | `--color-bar`, `--color-bar-key`, `--color-on-bar`     | `#262626`, keys `#3A3A3A`, text `#E9E7E2` | `#0F0F0F`, keys `#2A2A28`, text `#ECEBE7` | The top bar: the calculator's body. Its focus ring is its text colour. `--color-on-bar-muted` (`#BDBAB3`, dark `#A8A59E`) is declared for secondary text on the bar, and nothing uses it yet. |
| Signal: needs your hand | `--color-signal`, with `--color-on-signal` (ink) on it | `#F5A623`, the ET66's `=` key             | the same                                  | A dot beside what needs you, the primary key, the mark. Always a fill with ink on or beside it, never text, and never the only carrier of its meaning. See below.                             |
| Money in                | `--color-in`                                           | `#1C6890`                                 | `#4F9FD0`                                 | Charts, and an income amount where both directions share a column.                                                                                                                            |
| Money out               | `--color-out`                                          | `#C86400`                                 | `#E0801F`                                 | Charts only. In a table, money out is ink.                                                                                                                                                    |
| Backdrop                | `--color-backdrop`                                     | black at half opacity                     | the same                                  | What lies behind an open sheet.                                                                                                                                                               |

**The signal, in practice.** One dot, `.signalDot` in `client/src/ui/controls.module.css`, the only place its size and colour are set; every other use takes it with `composes`. It goes before the words or the number it belongs to, and an empty element draws none. It marks:

- what is left in the inbox, beside its count in the menu;
- what is uncategorised: the word "Uncategorised" in a transaction's category cell, and the Rules screen's line saying how many transactions are, when any are;
- two Common rules that overlap: beside the count of overlapping pairs after "Rules" in the menu, before "Common" on its tab, on each of the two rules' rows, and on the overlap in the rule's panel; and a rule that takes none, or whose category is deleted, merged or not there;
- a filter that is on, on its chip;
- a problem: a field that needs changing, a refused login, the unavailable line, and a save that did not happen because it failed, was refused, was too large or met a newer version. A notice says whether it is a problem (`problem` on a notice and on `SaveStatus`). A save where the other person's choice stands (a conflict, a rule or category that no longer applies, a category already gone) and "that rule is already there" are information, and carry no dot. A category name that is taken is a problem, as the person must change it.

What is chosen is not something that needs a hand, so it never takes the signal: a selected row is ringed in ink, a key that is down (the chosen category, a pressed toggle) is lit in ink, as the current screen is lit in the bar's text colour on the bar, and a ticked box is ink (`accent-color`). The primary key, the one that gives the answer, is the yellow key.

- **No red and no green.** "Over budget" is ink, words, and the bar running past its marker. An error is a signal dot and plain words.
- **A lens has a name, not a colour**, so colour stays free for meaning.
- **Contrast**, as the web's accessibility standard asks and no further:
  - text, muted text and money in, wherever they are text: at least 4.5:1 on ground and on panel;
  - the bar's text, and its secondary text, at least 4.5:1 on the bar and on its keys; ink on the signal at least 4.5:1 (it is about 8:1);
  - a text field's edge and the focus ring: at least 3:1 on ground and on panel, since nothing else marks them;
  - the soft key edge and the rules between rows are exempt: a key is identified by its label, and a rule only groups what its text already says;
  - the signal yellow is exempt for the same reason: it is never the only carrier of its meaning, since a count, a word or a label always goes with it.

  `client/src/styles/tokens.test.ts` reads `tokens.css` and checks every pair above in both themes, that light and dark declare the same tokens, that the signal is the same in both, and that no colour in either layer is red or green (no hue within 20° of red or green above a low chroma). So a later change of value cannot quietly break them.

- **The chart pair** passed the colour checks (lightness band, chroma, colour-blind separation, contrast) against their grounds in both themes; that is how a later pair is chosen too.
- **Dark is its own palette**, not an inversion: warm near-black ground, panels a step lighter, the signal unchanged.
- **A new colour** is a primitive and a semantic token naming its job, in light and in both dark blocks, with its contrast pair added to the test if it is ever text or the only mark of something.

## Type

- **Hanken Grotesk**, variable, self-hosted, under the SIL Open Font License. Its figures are tabular by default and equally wide in every weight, and its minus sign is as wide as a digit, so amounts, totals and signed columns line up without a feature switch. The app ships its latin and latin-ext subsets; how they are built and served is in [app.md](app.md).
- **Glyphs it does not have:** dots are drawn, never typed (it has no `◯` or `●`). The close mark `✕` and the arrow `→` are outside the subsets, and come from the system's fonts; the `›` between the Rules screen's tabs is inside them. An icon a word would do worse than is drawn (see Shape).
- **A small scale**, in `rem`, so text follows the reader's font size (principle 16):

  | Token          | Size       | Line height | For                                                                                |
  | -------------- | ---------- | ----------- | ---------------------------------------------------------------------------------- |
  | `--text-xs`    | 0.75 rem   | 1 rem       | Column heads, the second line of a phone's row.                                    |
  | `--text-sm`    | 0.8125 rem | 1.125 rem   | Secondary text.                                                                    |
  | `--text-base`  | 0.875 rem  | 1.25 rem    | Body text, rows and keys.                                                          |
  | `--text-lg`    | 1.125 rem  | 1.5 rem     | The wordmark, a sheet's title, a group's head.                                     |
  | `--text-xl`    | 1.625 rem  | 2 rem       | A title.                                                                           |
  | `--text-2xl`   | 2 rem      | 2.5 rem     | The one big number a screen may lead with, such as the inbox's amount.             |
  | `--text-input` | 1 rem      | —           | Text fields and selects, the bar's included, so a phone does not zoom in on focus. |

  Screen titles (`<h1>`) still take the browser's own heading size, twice the body, in bold. `--text-sm` and `--text-xl` are declared for secondary text and titles, and nothing uses them yet.

- **Weights:** 400 for text, 500 for emphasis on the bar's keys and in a row's counterparty, 700 for titles, figures and the wordmark. A select on the bar is 400, so its larger size does not make it the loudest key. A few subheads, group heads and the inbox's amount still use 600, from before the identity.

## Density and touch

The household has small hands and precise movements, and prefers seeing many rows to scrolling. Principle 16 says this in short.

- **A hit area is at least 24 px** (`--hit-min`), the floor of the web's accessibility standard at level AA, whatever the text size. It is the one size in `px`: a finger does not shrink with the text.
- **Keys and fields are 2 rem** (`--key`, 32 px at the default size), round.
- **A table row on a laptop is 1.875 rem** (`--row`, 30 px). **A list row on a phone has two lines**, the account, the arrow, the counterparty and the amount over the date and the category, about 52 px. What two lines leave out, the description, is in the row's sheet.
- **A panel beside a list.** Where a screen reads one item of a list at length, the Rules screen's rule, a laptop shows it in a panel beside the list once the screen is at least 52em wide, the width at which Transactions turns its rows into a table: the list takes three parts of the width and the panel two, the panel stays in view while the list scrolls, and the row it reads is ringed in ink, as a selected row is. Below that width the list is two-line rows and a tap opens the same content in a sheet, from the bottom of the screen. The panel and the sheet hold the same rows in the same order: a small muted line above the title saying where the item belongs, the title with its keys beside it, its fields as label and value, and the rest under a rule. Editing the item happens in the same panel or sheet: each field takes the place of its value, label beside field when the panel has room (28em) and above it when not, Cancel and Save take the place of the keys, and a sheet being edited has no Close and leaves a press on its backdrop alone, so a missed tap costs nothing. While it is edited, what else on the screen could start something, the list, the tabs and the screen's add key, rests at 45% opacity and is inert; the menu does not rest. A text area there grows with its text, up to eight lines, and has no resize handle. The screen decides which by measuring itself (`useWide` in `client/src/ui/wide.ts`), not by a container query, as the two forms differ in more than their styles.
- **Tabs are keys in a row**, as on the Rules screen: the open one down, lit in ink, each with its count in muted figures beside its name, `›` between them when their order means something, each `›` kept with the key after it when the row wraps, and one line under them about the open tab.
- **A table's columns are as wide as what they hold**, not shares of the width, so the columns read together stay together and their words do not drift to the left of wide cells. **On a laptop the date, the account, the amount and the category are never cut short**: each is exactly as wide as the widest it holds in the whole result, the rows not yet drawn included, so drawing more never widens a column. The counterparty takes up to a long name, and what is left goes to the column read last and not across, the description. When room is short, those two give it up, the description first, and only they ever end in an ellipsis. On a phone the rows are two lines and cut as they always have.
- **The widths are measured, not guessed.** A character count does not tell widths apart, since letters differ in width: two account keys of nine letters can differ by a letter's width. The screen measures text on a canvas that is never shown, so measuring lays nothing out, and keeps what it measured until a face arrives. It measures a handful of texts per column, not every row: every digit in Hanken Grotesk is as wide as any other, so one date stands for all of its shape (its month, one or two digits in the day, a year or none) and the largest amount for all of its sign and currency. The pass over the result makes nothing per row; it takes about half a millisecond for 4,000 rows and 6 ms for 100,000. The widths are in em, so they follow the reader's text size.
- **Text is left-aligned and numbers right-aligned, each column's head with its cells.** Where a right-aligned column meets a left-aligned one, the number's end and the text's start face each other across the one gap and look joined, so the text column stands a further gap off (1 rem, so 1.75 rem in all). Where a left-aligned column meets a right-aligned one the gap is already wide, and capping the left one's width keeps it from growing.
- **The Totals table** reads as one panel. Groups are bold and their categories indented under them, and Spending and Kept are set off by a rule above them. Total and Per month are set off from the months by a rule, and the current month, which is in neither, stands apart after them, in muted ink on `--color-ground` (there is no tint token, so the page's own colour is the tint). When the table is wider than its panel it scrolls sideways inside it and the row names stay in place. One month on its own is capped at 36 rem, as wide as a phone needs and no wider on a laptop, with its two amounts 6 rem wide. A category's name with a description is underlined with dots in muted ink, and its note is drawn in the bar's colours with the panel's corners, so it stands off the panel it lies over without a shadow, at most 20 rem wide, under the name or above it when there is no room, inside the window. It is a popover in the top layer, so the panel's sideways scroll does not cut it off.
- **A missed tap should cost nothing**: what a tap does can be undone or changed back, from where it was done or from the screen that owns it, and where it cannot yet, the gap is written down here. The gaps today, from the audit in the visual identity's spec:
  - Deleting a category also deletes what was merged into it, and restoring it does not bring those merges back: each is restored as a category of its own and merged again by hand.
  - A transaction categorised in the inbox, by "Just this one" or "Always", has no way back from the inbox itself, and the notice does not link to the rule it made. The way back is from the transactions or the rules.
  - The app keeps no earlier version of a rule, and a deleted rule has no restore, so undoing an edit or a deletion means writing the rule again.
  - Setting transactions by hand, or sending them back to the rules, does not keep the categories they had by hand before, so a selection with different earlier categories cannot be put back in one step.
  - A skip cannot be undone without leaving the inbox; the skipped transaction comes back when the screen or the lens changes, or the page is loaded again.
  - Logging out is one tap with nothing asked, and loses what was typed and not saved, an open preview and this visit's skips.
  - A lens switch starts each screen again, so what was typed and not saved is lost.

## Shape and material

- **Two shapes.** Keys and fields are fully round (`--radius-full`); panels have a 1 rem radius (`--radius-panel`); rows inside a panel are square. A field of several lines takes the panel's corners, since it cannot be round at its ends.
- **Where the money went** is drawn as a strip of calculator tape at the top of a transaction's sheet: a rail down the left, a ring at From and at To, an arrowhead before To, and the amount on the rail between them, in the money-in colour when it is money in. The names have the sheet's whole width, so none is cut. A rule under it, no box.
- **Flat.** No shadows, no gradients, no glass. A panel is told from the ground by its colour, a row from the next by a rule. A sheet has no border: its panel colour against the backdrop is enough.
- **Icons** are few, drawn in a single stroke weight, and only where a word would be worse: the menu key's three lines, a select's chevron, and the arrow of a transaction's row, which says which way the money went between two names that are already words. A select draws its own chevron in its text colour, inset from its round end as far as its text is from the other; the browser's own sits against the edge, where the round end crowds it. Under forced colours the browser's own comes back. The same chevron follows the words of every control that opens and closes what follows it (Filters, a rule's More, a move's Show, an overlap's "Show the n"): down while shut, up while open, turned at once, so open and shut differ on screen as well as to a screen reader. No emoji.

## Motion

Almost none. A change appears at once; at most a short fade where something opens. Nothing moves to attract attention. Under reduced motion, nothing moves.

## Charts

The rules the first charts start from:

- **The title states the finding**, checked against the data: "Spending stayed under income in 30 of 35 periods".
- **Money in and money out** in their two colours; 2 px lines; a direct label at the end of each line and a legend; a hover or tap readout of the period.
- **A one-off** is marked on its point, and named in the readout. **An incomplete period** is a grey band with the missing account named, never a number (principle 15).
- **Bars and lines, no pies** (principle 7). One axis per chart.
- **A table under the chart** holds the same numbers.

What the wall chart and income over time settled ([their spec](specs/2026-12-15-wall-chart-and-income.md)):

- **A running average over faint months.** The average of the twelve months up to each month is a 2 px line, over the faint line of each month on its own (1 px at 35%). With fewer than twelve months there is no average, and the monthly lines are drawn at full weight.
- **The chosen month.** The chart is one focusable element: ← → Home End move the choice, hovering and tapping choose it, and a 1 px ink rule marks it. The readout under the chart is text, `aria-live="polite"`, and the chart itself is an image named by its title.
- **A one-off** is a ring in the line's or bar's colour on the panel, drawn only while the Leave out one-offs switch is off.
- **A reference line** (an average, a lowest month) is a dashed ink hairline, labelled at its right end; labels that would overlap are moved apart, the lowest staying by its line.
- **The axis** has round ticks of 1, 2 or 5 × 10ⁿ, four to six of them with 0, in whole euros, over hairline gridlines. The month axis marks the first month and each January: the short month with the year under it, or the year alone on a narrow chart.
- **Direct labels** sit beside the right end of their line, left-aligned just past its last point, in a gutter the plot leaves at its right, as wide as the widest label and a small gap, so no label is drawn over a line or a ring. Labels that would overlap are moved apart, the lower one down, and never below the plot onto the month axis: there they are moved up instead.
- **Size.** 320 px high on a laptop and 240 px on a phone, the width measured. The chart is laid out in its labels' size (`--text-xs`).
- **Under the Content Security Policy**, positions are SVG attributes and every colour comes from a class.

## What it never does

A checklist to read a screen against before it ships:

- Every colour, line and movement has a job.
- No red and no green. Nothing reads as an alarm or a reward.
- The signal marks what needs a hand, and nothing else: not a selection, not a choice, not decoration.
- No gradients, shadows, glows, pulsing dots, glass, or cards inside cards. Space and rules before boxes.
- No badges but counts of things that need a hand.
- No eyebrows, and no decorative monospace. A line above a title states a fact about what it titles, such as a rule's tab and its place in the order, or is left out.
- No copy that praises, blames, hurries or cheers: no exclamation marks, no emoji, no "Oops", no "Great job".
- Copy about the household's money, never about the stack. Plain nouns and verbs.
- Every number through `format.ts`, every word through `copy.ts`.
