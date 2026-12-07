# Spec: the visual identity

A slice between 5c and 5d of the build order in [architecture.md](../architecture.md): what Money looks like and how it talks, written down once in a durable doc, and applied to the client and the Android app as it stands, before 5d builds new screens on top of it. Written 2026-12-07. Once it has shipped this file is history and is not kept up to date.

## Goal

The app gets an identity of its own in place of the placeholder black and white: a character, a voice, a mark, colours with one job each, a typeface, a density, a shape and a few rules for charts and motion. It is written into a new durable doc, `docs/visual-design.md`, and carried into the existing shell, login and four screens through the tokens, the typeface, number formatting and the copy. Their layouts stay as they are. Each later slice designs its own screens on these foundations.

## Why

The interface was built on placeholders on purpose ([app.md](../app.md): "the typeface is the UX work's to change", "every word the app shows is placeholder copy"), and the black and white has started to grate. 5d brings the first charts and the first screens for looking back. Building them on the foundations is cheaper than retrofitting them.

## How it was decided

Six mood boards were drawn on a design canvas outside this repository (the household's "Money mood boards" canvas; its page "Braun calculator" holds the chosen boards, light and dark, laptop and phone, and the builder works with it open), each with the transaction table and the wall chart over the same invented data: a trading terminal, a wizarding bank, a Swiss private bank, a bookkeeper's ledger, a Braun calculator, and a store of Rams-inspired components. The household chose the **Braun calculator** (the ET66 and its kin), and it was then drawn for laptop and phone, light and dark. Two pieces of reading shaped the method: a catalogue of the patterns machine-made interfaces fall into, and an essay on giving a site personality through type, colour and detail while keeping navigation conventional. The density comes from a network dashboard the household uses and likes: many rows, thin rules, colour kept for meaning.

## Goals, non-goals, anti-goals

- **Goal:** `docs/visual-design.md`, the durable reference for every later slice: character, voice, language and numbers, mark, colour, type, density, shape, motion, charts, and what the app never does.
- **Goal:** the shell, the login and the four screens wear the identity: new token values in light and dark, Hanken Grotesk, British number formatting, the denser sizes, and copy rewritten in the voice.
- **Goal:** the mark everywhere a mark is shown: the favicon, the Android launcher icon, the wordmark in the top bar.
- **Goal:** principles 10, 11 and 16 in [ux-principles.md](../ux-principles.md) and the frontend principles in [app.md](../app.md) say what is now true.
- **Non-goal:** new layouts for the existing screens, new screens, charts in the app (5d draws the first), illustration, onboarding, a Dutch interface.
- **Anti-goal:** red and green, anywhere. Nothing in the app reads as an alarm or a reward.
- **Anti-goal:** copy that praises, blames, hurries or cheers: no exclamation marks, no emoji, no "Oops", no "Great job".
- **Anti-goal:** decoration without a job: gradients, shadows, glows, pulsing dots, badges on normal states, monospace eyebrows, cards inside cards.
- **Anti-goal:** a new dependency. The font is a committed file, like Inter today; the icon is hand-written SVG and vector XML.

## The identity

What `docs/visual-design.md` holds, as decided. The builder writes it as a durable doc, in the house style of the other flat docs.

### Character

Money is a calm, older person with grey hair and natural authority. Honest and soft-spoken: they show the facts as they are, in a mild tone. In a room of loud people they are listened to when they speak, and they do not speak often. They report without judging, and when asked to judge, they can. The Braun calculator is the same person as an object: quiet, exact, well made, and with one key that gives you the answer.

### Voice

- **Speaks when spoken to.** Nothing unprompted: no tips, no commentary, no badges but counts of things that need a hand. This is principle 6, with its reason.
- **Facts first, in few words.** A number and what it refers to. No adjectives, no exclamation marks, no praise, no blame. Authority comes from precision, such as saying as of when (principle 15), never from emphasis.
- **Mild.** Being over a budget is a fact stated plainly, in ink: "Groceries: 84 over, 6 days left."
- **Judges only when asked**, and then against the household's own past (principle 18), never against others: "Higher than 10 of the last 12 periods, mostly eating out."

| Situation      | Not                                | Money says                                                             |
| -------------- | ---------------------------------- | ---------------------------------------------------------------------- |
| Over budget    | "Oops! You overspent on groceries" | "Groceries: 84 over, 6 days left."                                     |
| Inbox empty    | "🎉 All caught up!"                | "Nothing left to categorise."                                          |
| A good period  | "Great job saving!"                | "Kept €1,240 this period, 21% of income."                              |
| Missing data   | "Error: data missing!"             | "October is incomplete: the card account has no data before the 12th." |
| A failed save  | "Something went wrong :("          | "Not saved: the rule changed in another window. Reload to see it."     |
| Asked to judge | —                                  | "Higher than 10 of the last 12 periods, mostly eating out."            |

### Language and numbers

- **British English, everywhere**, the interface included. This settles principle 11: the household speaks English as much as Dutch, its devices are set to British English, and its categories are already English. Spelling is British ("categorise", "colour", "cancelled").
- **Amounts in the British form:** `€1,240.50`. The euro sign goes on a figure that stands alone (a total, a budget, a key figure, headroom), and not on every row of a table or list, where the column or the screen carries it. A true minus sign, U+2212 (`−84.20`, `−€84.20`), where both directions can appear; no sign where everything shown is spending ("84 over"). A plus sign only where income and spending share a column.
- **Dates and times:** `24 Nov 2026`, `Mon 24 Nov`, 24-hour times (`03:10`).
- **Sorting** follows British English too: the collator's locale moves with the number format.
- **Typing an amount:** both habits are read, and the British form is shown back. One separator followed by one or two digits is the decimal mark, so `12.50` and `12,50` are both twelve fifty; a separator followed by three digits groups thousands, so `1,240` and `1.240` are both one thousand two hundred and forty. The hint reads "Type it like 12.50", and a field shows back what it understood in the British form.
- **In scope now:** every date and amount the app shows takes this form, including the dates shown today as ISO text (rows, the inbox card, the sheet, previews, filters).

### The mark

The ET66's equals key: a round key in the signal yellow with a dark `=` on it. Beside it the wordmark, **Money**, in Hanken Grotesk at its boldest weight used in the interface. The name is settled: `Money`.

- **Favicon** (`client/src/icon.svg`): the yellow round key with the `=`, nothing behind it.
- **Android launcher icon:** the calculator itself, a charcoal body (the background layer) with the yellow key and its `=` (the foreground layer) inside the adaptive icon's safe zone; the monochrome layer is the key's outline and the `=`.
- **Top bar:** the key, small, before the wordmark.

### Colour

Every colour has one job. Neutrals are warm greys, in light and in dark; colour is kept for meaning.

| Job                     | Light                                     | Dark                                      | Where                                                                                                                                                                                                                               |
| ----------------------- | ----------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ground                  | `#E9E7E2`                                 | `#1C1C1B`                                 | The page.                                                                                                                                                                                                                           |
| Panel                   | `#F6F5F2`                                 | `#262624`                                 | What sits on the page: a list, a table, a figure, a sheet.                                                                                                                                                                          |
| Ink                     | `#1E1E1E`                                 | `#ECEBE7`                                 | Text, and the focus ring.                                                                                                                                                                                                           |
| Muted ink               | `#56544F`                                 | `#A8A59E`                                 | Secondary text: dates, descriptions, labels.                                                                                                                                                                                        |
| Rule                    | `#DEDBD4`                                 | `#33322F`                                 | Lines between rows.                                                                                                                                                                                                                 |
| Key edge                | `#C4C0B7`                                 | `#45443F`                                 | The soft edge of a key or a select, which its label already identifies.                                                                                                                                                             |
| Field edge              | `#858076`                                 | `#7F7B72`                                 | The edge of a text field, which nothing else marks.                                                                                                                                                                                 |
| Bar                     | `#262626`, keys `#3A3A3A`, text `#E9E7E2` | `#0F0F0F`, keys `#2A2A28`, text `#ECEBE7` | The top bar: the calculator's body.                                                                                                                                                                                                 |
| Signal: needs your hand | the ET66's `=` key, about `#F5A623`       | the same                                  | A dot beside what needs you (the inbox count, what is uncategorised, a filter that is on, a failed save), the primary key, the mark. Always a fill with ink on or beside it, never text, and never the only carrier of its meaning. |
| Money in                | `#1C6890`                                 | `#4F9FD0`                                 | Charts only, and an income amount where both directions share a column.                                                                                                                                                             |
| Money out               | `#C86400`                                 | `#E0801F`                                 | Charts only.                                                                                                                                                                                                                        |

- **No red and no green.** "Over budget" is ink, words, and the bar running past its marker. An error is a signal dot and plain words.
- **A lens has a name, not a colour**, so colour stays free for meaning.
- **Contrast**, as the web's accessibility standard asks and no further:
  - text, muted text and money in, wherever they are text: at least 4.5:1 on ground and on panel;
  - a text field's edge and the focus ring: at least 3:1 on ground and on panel, since nothing else marks them;
  - the soft key edge and the rules between rows are exempt: a key is identified by its label, and a rule only groups what its text already says;
  - the signal yellow is exempt for the same reason: it is never the only carrier of its meaning, since a count, a word or a label always goes with it. Ink on the yellow is 8:1.

  The chart pair passed the colour checks (lightness band, chroma, colour-blind separation, contrast) against their grounds in both themes; that is how a later pair is chosen too.

- **Dark is its own palette**, not an inversion: warm near-black ground, panels a step lighter, the signal unchanged.

### Type

- **Hanken Grotesk**, variable, self-hosted in place of Inter, under the SIL Open Font License. Its figures are tabular by default and equally wide in every weight, and its minus sign is as wide as a digit, so amounts, totals and signed columns line up without a feature switch. It has `€`, `−`, `–`, `·`, `’` and `…`; it has no `◯` or `●`, so dots are drawn, not typed.
- **A small scale:** a body size, one smaller for secondary text, and two or three larger for titles and the one big number a screen may lead with. Weights 400 for text, 500 for emphasis in rows, 700 for titles and figures.
- Text still follows the reader's font size (principle 16): the scale is in `rem`.

### Density and touch

This replaces "touch targets are at least 44px and aim for 48" in principle 16 and in app.md. The household has small hands and precise movements, and prefers seeing many rows to scrolling.

- **A hit area is at least 24 px**, the floor of the web's accessibility standard at level AA, whatever the text size.
- **Keys are 2 rem** (32 px at the default size), round.
- **A table row on a laptop is about 1.875 rem** (30 px); **a list row on a phone has two lines**, the counterparty and the amount over the date and the category, about 52 px.
- **A missed tap costs nothing**: what a tap does can be undone or changed back.

### Shape and material

- **Keys and fields are fully round**; panels have a 1 rem radius; rows inside a panel are square.
- **Flat.** No shadows, no gradients, no glass. A panel is told from the ground by its colour, a row from the next by a rule.
- **Icons** are few, drawn in a single stroke weight, and only where a word would be worse (the menu button, a close mark). No emoji.

### Motion

Almost none. A change appears at once; at most a short fade where something opens. Nothing moves to attract attention. Under reduced motion, nothing moves.

### Charts

The rules 5d starts from:

- **The title states the finding**, checked against the data: "Spending stayed under income in 30 of 35 periods".
- **Money in and money out** in their two colours; 2 px lines; a direct label at the end of each line and a legend; a hover or tap readout of the period.
- **A one-off** is marked on its point, and named in the readout. **An incomplete period** is a grey band with the missing account named, never a number (principle 15).
- **Bars and lines, no pies** (principle 7). One axis per chart.
- **A table under the chart** holds the same numbers.

### What it never does

The anti-goals above, kept in the doc as a short checklist to read a screen against before it ships: every colour, line and movement has a job; no eyebrows or decorative monospace; badges only for states that need a hand; copy about the household's money, never about the stack; plain nouns and verbs; space and rules before boxes; no emoji.

## What changes

- **`client/src/styles/tokens.css`:** the primitive layer gets the warm greys, the signal, the bar and the chart pair; the semantic layer gets the jobs in the colour table, light and dark, replacing the blue accent and the red danger; the type scale, the keys' and rows' sizes and the radii follow the sections above. `--touch-min` and `--touch-aim` give way to the 24 px hit floor and the key size.
- **The shell:** the top bar becomes the calculator's body (the bar colours), with the mark and wordmark, and its menu items, lens switch and theme control as round keys. Its structure and behaviour stay as [app.md](../app.md) describes them, with one addition: the inbox's menu item carries the count of what is left to categorise, with a signal dot, as on the boards.
- **Filters:** a filter that is on carries a signal dot, as on the boards.
- **Dates:** one date formatter in the client, used everywhere a date is shown.
- **The font:** Hanken Grotesk's variable `woff2` and its licence in `client/src/fonts/` in place of Inter's; `fonts.css` with fallback metrics worked out from the two fonts' metrics, as Inter's are; `build.ts`, its tests and the image check where they name Inter's files.
- **`client/src/format.ts`:** the locale becomes `en-GB`; amounts in the form above, with an option to leave the euro sign out and the true minus sign. The collator in `transactions/query.ts` follows it.
- **`client/src/copy.ts`:** every string rewritten in the voice and in British English. The keys and the functions' shapes stay.
- **Components:** each screen's CSS follows the new tokens and the density, within its existing layout.
- **`client/src/icon.svg`:** the mark.
- **Android:** `ic_launcher_foreground.xml`, a background colour and a monochrome drawable for the launcher icon; `colors.xml` in `values` and `values-night` following the new ground, ink, edge and pressed colours. The status bar strip takes the bar's colour with light icons, in both themes, so it reads as part of the calculator's body; the navigation bar strip keeps the ground. A version bump ships it; the user pushes the release tag.
- **Docs:** `docs/visual-design.md`, new; principles 10, 11 and 16 and the status line of [ux-principles.md](../ux-principles.md); the frontend principles in [app.md](../app.md) (touch targets, the typeface, the placeholder copy); the icon in [android.md](../android.md); the status and build order in [architecture.md](../architecture.md).

## Approaches

Three ways to bring the identity in were weighed.

- **A. The doc, then one foundations slice before 5d.** The identity is written down, and one slice carries it into the existing app through the tokens, the typeface, the formatting, the copy, the mark and the density, leaving the layouts. 5d starts from finished foundations. **Chosen.** The semantic token layer was built for this swap, so most of the look changes by value, not by code.
- **B. The doc only, applied slice by slice.** Nothing built now, but the app would look half old and half new for months, and every slice would carry restyling that is not its own.
- **C. Every screen designed first, then built.** The most certainty about the result, but it is the detailed screen design the household did not want yet, and it delays 5d longest.

## Tests

- **`format.test.ts`:** the British form, the true minus sign, the option without the euro sign, and a currency with no minor units.
- **The tokens:** a test reads `tokens.css` and checks the contrast pairs above, in both themes, so a later change of a value cannot quietly break them.
- **The build:** `build.test.ts` and the image check follow the font's new file and licence names.
- **The copy:** a test fails on `!` and on an emoji in any string of `copy.ts`.
- **Tier 2s:** the built client still serves and logs in.
- **By eye:** the four screens and the login, on a phone width and a laptop width, in light and in dark, against the boards, before the slice is called done.

## Left to the builder

- The signal yellow's exact value, sampled from the ET66's key and checked for 3:1 as a fill edge against both grounds; it is the same value in the mark, the Android icon and the interface.
- Where to get Hanken Grotesk's variable `woff2` and its licence from its upstream release, and the fallback metric overrides, computed from the font's tables as Inter's were, with no new dependency.
- The names of the semantic tokens, as long as each names a job, not a colour.
- The exact type scale and how each screen's CSS meets the density, within its layout.
- The wording of every string, within the voice and the examples above.
- Which existing actions already undo, and which need a way back for "a missed tap costs nothing" to hold; a gap is written down in the spec's closing section, not built.
- The adaptive icon's geometry inside its safe zone.
