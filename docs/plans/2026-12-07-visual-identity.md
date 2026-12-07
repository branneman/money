# The visual identity: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** carry the Braun-calculator identity into the existing client and Android app (numbers and dates, tokens, typeface, shell and mark, density, copy, launcher icon), and write it into `docs/visual-design.md`.

**Architecture:** most of the look changes by value in the semantic token layer of `client/src/styles/tokens.css`; the components move to the new semantic names once. Formatting moves to British English in `client/src/format.ts`, with one date formatter and a more forgiving amount parser. Layouts stay; only the shell's top bar gains the mark and the inbox count.

**Tech stack:** TypeScript run by Node without a build step, React client bundled by esbuild, CSS Modules with cascade layers, `node:test`; Kotlin and Android resources for the shell app.

**Spec:** [docs/specs/2026-12-07-visual-identity.md](../specs/2026-12-07-visual-identity.md). Read it first: it holds the identity, the colour values, the voice and its examples. This plan does not repeat them.

## Global constraints

- Work in this worktree (`.claude/worktrees/visual-identity`, branch `worktree-visual-identity`); `npm ci` has run. Tests through `npm test`, never a bare `node --test`.
- No new dependency of any kind. The font is a committed file; icons are hand-written SVG and vector XML.
- No bank is named anywhere; all data in tests and examples is synthetic; every invented IBAN uses check digits `00`.
- Conventional commits, scope by workspace (`client`, `docs`, …), no scope when a change spans several. Never `--no-verify`.
- British English in every string and doc: "categorise", "colour", "cancelled".
- Amounts: `€1,240.50`; the minus is U+2212; the euro sign only on figures that stand alone; a plus only where income and spending share a column.
- Dates: `24 Nov 2026`; month names `Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec` (never `Sept`); 24-hour times.
- No red, no green, no shadows, no gradients, no emoji, no `!` in copy.
- Hit areas at least 24 px; keys 2 rem; laptop rows about 1.875 rem.
- Nothing but borders and the 24 px hit floor in `px`; the type, spacing and radii in `rem`.

## Review focus

1. **A typed amount with both separators** (`1.240,50`, `1,240.50`) or a stray one (`12.345.67`, `1,2345`): read as the household meant, or refused with the field's message, never silently a different number. Tests in Task 1.
2. **A saved rule's amount opened again** in the editor: shown back in the British form and saved unchanged (`amountText` and `parseAmountText` round-trip). Test in Task 1.
3. **September and a year other than this one** in a short date: `Sep`, and the year shown when it is not this year. Tests in Task 1.
4. **The dark theme's contrast**, chosen by the system and by the override (`tokens.css` declares it twice): both copies identical and both pass. Test in Task 2.
5. **An error state** (a failed save, a refused login, a field's message) is still visible and still says what happened with red gone: a signal dot and ink words. Checked by eye in Task 5, against each screen's error path.

---

### Task 1: British numbers and dates, as pure functions

**Files:**

- Modify: `client/src/format.ts`, `client/src/format.test.ts`
- Modify: `client/src/transactions/filters.ts` (`parseAmountText`, `monthsOf` stays), `client/src/transactions/filters.test.ts`
- Modify: `client/src/rules/form.ts` (`amountText`), `client/src/rules/form.test.ts`
- Modify: `client/src/copy.ts`: only the three amount hints (`notAnAmount` twice, `amountHint`) to say `12.50`

**Interfaces:**

- Produces, from `client/src/format.ts`:
  - `export const LOCALE = "en-GB";` (the collator in `transactions/query.ts` already imports it)
  - `export const MINUS = "−";`
  - `export type AmountOptions = { symbol?: boolean; sign?: "negative" | "always" };`, defaults `symbol: true`, `sign: "negative"`
  - `export const formatAmount = (amount: number, currency: string, options?: AmountOptions): string`
  - `export const formatDate = (iso: string): string`: `"2026-11-24"` to `"24 Nov 2026"`
  - `export const formatShortDate = (iso: string, thisYear: number): string`: `"24 Nov"` in `thisYear`, else `"24 Nov 2025"`
  - `export const formatMonth = (month: string): string`: `"2026-11"` to `"Nov 2026"`
- Produces, unchanged signatures: `parseAmountText(text: string): number | null | "invalid"` in `filters.ts`; `amountText(minor: number): string` in `rules/form.ts`.

- [ ] **Step 1: Write the failing tests** in `format.test.ts`, replacing the two there:

```ts
test("a euro amount in the British form, minus sign first", () => {
  assert.equal(formatAmount(124050, "EUR"), "€1,240.50");
  assert.equal(formatAmount(-8420, "EUR"), "−€84.20");
  assert.equal(formatAmount(-8420, "EUR", { symbol: false }), "−84.20");
  assert.equal(formatAmount(7900, "EUR", { symbol: false, sign: "always" }), "+79.00");
  assert.equal(formatAmount(0, "EUR", { sign: "always" }), "€0.00");
});
test("a currency without minor units is not divided", () => {
  assert.equal(formatAmount(500, "JPY", { symbol: false }), "500");
});
test("dates in the British form, with September as Sep", () => {
  assert.equal(formatDate("2026-09-04"), "4 Sep 2026");
  assert.equal(formatShortDate("2026-11-24", 2026), "24 Nov");
  assert.equal(formatShortDate("2025-11-24", 2026), "24 Nov 2025");
  assert.equal(formatMonth("2026-11"), "Nov 2026");
});
```

In `filters.test.ts`, a test `parseAmountText reads both habits` with: `"12"`→`1200`, `"12.5"`→`1250`, `"12,50"`→`1250`, `"12.50"`→`1250`, `"1,24"`→`124`, `"1,240"`→`124000`, `"1.240"`→`124000`, `"1,240.50"`→`124050`, `"1.240,50"`→`124050`, `"1,240,000"`→`124000000`, `"1234,5"`→`123450`, and `"invalid"` for `"12.345.67"`, `"1,2345"`, `"12."`, `"-5"`, `"€12"`, `"1,240,50"`. Keep the existing `""` and `"  "` cases.

In `form.test.ts`, replace the `amountText` test: `amountText(1250)` is `"12.50"`, `amountText(124050)` is `"1,240.50"`, `amountText(1200)` is `"12"`, `amountText(5)` is `"0.05"`, `amountText(0)` is `"0"`; and for each of `[0, 5, 1200, 1250, 124050, 100000000]`, `parseAmountText(amountText(x)) === x`.

- [ ] **Step 2: Run `npm test`.** Expected: the new tests fail (Dutch output, `"1,240"` read as `12.40`).

- [ ] **Step 3: Implement.** `formatAmount` formats the absolute value with `Intl.NumberFormat(LOCALE, { style: "currency", currency, currencyDisplay: "narrowSymbol" })`, or without `style` and with `minimumFractionDigits`/`maximumFractionDigits` set to `minorUnits(currency)` when `symbol` is false, then puts `MINUS` or `+` in front itself (zero takes no sign). The date functions use their own month table, not `Intl`, so no ICU version can print `Sept`, and read the ISO string's parts directly, so no time zone moves a date. `parseAmountText` follows the spec's rule:

```ts
// Whole units, optionally grouped in threes by one separator, then optionally a decimal
// mark of the other separator with one or two digits.
const AMOUNT = /^(?:(\d{1,3}(?:([.,])\d{3})+)|(\d+))(?:([.,])(\d{1,2}))?$/;
// Refuse when the group separator and the decimal mark are the same character.
```

`amountText` writes the British form: `formatAmount(minor, "EUR", { symbol: false })` without the `.00` for whole euros.

- [ ] **Step 4: Run `npm test`.** Expected: all pass, including the round trip.

- [ ] **Step 5: Commit:** `feat(client): British numbers and dates, and amounts typed either way`

### Task 2: The tokens: colour jobs, density and shape

**Files:**

- Modify: `client/src/styles/tokens.css`
- Create: `client/src/styles/tokens.test.ts`
- Modify: every `*.module.css` and `client/src/styles/*.css` that names a token this task removes

**Interfaces:**

- Produces, in the semantic layer (light under `:root, :root[data-theme="light"]`, dark under the media query and `:root[data-theme="dark"]`, the two dark copies identical): `--color-ground`, `--color-panel`, `--color-ink`, `--color-ink-muted`, `--color-rule`, `--color-key-edge`, `--color-field-edge`, `--color-bar`, `--color-bar-key`, `--color-on-bar`, `--color-on-bar-muted`, `--color-signal`, `--color-on-signal`, `--color-in`, `--color-out`, `--color-focus` (= ink), `--color-backdrop`. Values from the spec's colour table, with `--color-signal: #F5A623` in both themes; `--color-on-bar-muted` is `#BDBAB3` light and `#A8A59E` dark; `--color-on-signal` is the ink `#1E1E1E` in both.
- Produces, sizes: `--hit-min: 24px`, `--key: 2rem`, `--row: 1.875rem`, `--radius-panel: 1rem`, `--radius-full: 999rem`; the type scale `--text-xs` 0.75rem, `--text-sm` 0.8125rem, `--text-base` 0.875rem, `--text-lg` 1.125rem, `--text-xl` 1.625rem, `--text-2xl` 2rem, each with a `--leading-*`; `--text-input: 1rem` for fields.
- Removes: `--color-surface`, `--color-text`, `--color-text-muted`, `--color-accent`, `--color-on-accent`, `--color-danger`, `--color-border`, `--touch-min`, `--touch-aim`, the blue and red primitives.

- [ ] **Step 1: Write the failing test** `tokens.test.ts`: it reads `tokens.css` (`new URL("./tokens.css", import.meta.url)`), resolves each semantic token through the primitive layer for light and for each dark block, and asserts:
  - the media-query dark block and the `data-theme="dark"` block declare the same tokens with the same values;
  - at least 4.5:1: ink, ink-muted and in, each on ground and on panel; on-bar and on-bar-muted on bar and on bar-key; on-signal on signal;
  - at least 3:1: field-edge and focus, each on ground and on panel;
  - no token in either layer is a red or a green (OKLCH hue within 20° of 29° or of 142°, with chroma above 0.08), so the anti-goal stays tested.
    The WCAG ratio is `(L1 + 0.05) / (L2 + 0.05)` over relative luminance.

- [ ] **Step 2: Run `npm test`.** Expected: fails, since the new tokens do not exist.

- [ ] **Step 3: Rewrite `tokens.css`** with the produced tokens, keeping its comments' style and the cascade layer. Then move every component to the new names: `surface` becomes `ground` for the page and `panel` for what sits on it, `text` becomes `ink`, `border` becomes `key-edge` (keys, selects) or `field-edge` (text fields), `accent` becomes the signal fill on the primary key with `on-signal` text, `touch-aim`/`touch-min` become `--key` for keys and `--hit-min` for the rest. Each `--color-danger` (Sheet, Inbox, TopBar, Categories twice, Login, Rules) becomes ink text after a signal dot: a `::before` of `0.5em` circle in `--color-signal`. The one danger border in Categories becomes `--color-field-edge`.

- [ ] **Step 4: Verify.** `npm test` passes; `grep -rn "color-danger\|color-surface\|color-text\b\|color-accent\|color-border\|touch-aim\|touch-min" client/src` finds nothing; `npm run typecheck && npm run lint && npm run format:check` pass.

- [ ] **Step 5: Commit:** `feat(client): the identity's colours, sizes and shape as tokens`

### Task 3: Hanken Grotesk in place of Inter

**Files:**

- Create: `client/src/fonts/HankenGrotesk-latin.woff2`, `client/src/fonts/HankenGrotesk-latin-ext.woff2`, `client/src/fonts/OFL.txt` (Hanken's licence, replacing Inter's)
- Delete: `client/src/fonts/InterVariable.woff2`
- Modify: `client/src/styles/fonts.css`, `client/src/styles/tokens.css` (`--font-sans`), `client/build.ts`, `client/build.test.ts`, `scripts/check-image.sh`

**Interfaces:**

- Produces: `--font-sans: "Hanken Grotesk", "Hanken Grotesk fallback", system-ui, sans-serif;`, the licence shipped as `Hanken-Grotesk-OFL.txt`, the latin file preloaded from `index.html`.

- [ ] **Step 1: Fetch the font.** The variable woff2 files for `Hanken Grotesk:wght@100..900`, latin and latin-ext, from the Google Fonts CSS2 API with a current browser user agent (it serves woff2 with each file's `unicode-range`), and `OFL.txt` from the family's folder in the `google/fonts` repository. Record both sources and the `unicode-range` of each file in the `fonts.css` comment.

- [ ] **Step 2: Work out the fallback metrics** with a throwaway script in the session's scratchpad, never committed: read `hhea` and `OS/2` from `HankenGrotesk[wght].ttf` in `google/fonts`, and the average width the way `fonts.css` documents for Inter, so `size-adjust`, `ascent-override`, `descent-override` and `line-gap-override` follow the same formulas. Write the inputs and results into the `fonts.css` comment as Inter's are.

- [ ] **Step 3: Update `fonts.css`** (two `@font-face` rules with `unicode-range`, `font-weight: 100 900`, `font-display: swap`; the `"Hanken Grotesk fallback"` face on local Arial with the new numbers), `build.ts` (`FONT_SOURCE` to the latin file, `LICENCE_NAME` to `Hanken-Grotesk-OFL.txt`, the latin-ext file hashed into `assets/` but not preloaded), `build.test.ts` and `check-image.sh` to the new names.

- [ ] **Step 4: Verify.** `npm test` passes; `npm run build:client` writes `Hanken-Grotesk-OFL.txt`, both woff2 files under `assets/` and a preload of the latin one only; `docker build -t money:local . && scripts/check-image.sh money:local` passes.

- [ ] **Step 5: Commit:** `feat(client): Hanken Grotesk, self-hosted, in place of Inter`

### Task 4: The shell, the mark and the signal dots

**Files:**

- Modify: `client/src/icon.svg`
- Create: `client/src/shell/Mark.tsx` and its CSS module
- Modify: `client/src/shell/TopBar.tsx`, `TopBar.module.css`, `Shell.module.css`, `LensSlot.module.css`, `client/src/app/Menu.tsx`, `Menu.module.css`, `client/src/app/App.tsx`, `client/src/theme/ThemeControl.tsx` (class only), `client/src/transactions/FilterBar.tsx` and `Transactions.module.css` (the active-filter dot)

**Interfaces:**

- Consumes: the tokens from Task 2; `uncategorisedCount(rows: readonly Row[]): number` from `client/src/inbox/queue.ts`.
- Produces: `Menu` takes `inboxLeft: number | null` (null while the data loads); `TopBar` passes it through; `Mark` renders the key with its `=` and the wordmark `Money`, `aria-hidden` on the drawing.

- [ ] **Step 1: The mark.** `icon.svg`: a circle in the signal yellow filling the 32 by 32 view box, with two dark bars for the `=`, as on the ET66 key. `Mark.tsx`: the same drawing inline at about 1 rem, then "Money" in the boldest interface weight.

- [ ] **Step 2: The bar.** The top bar takes `--color-bar` with `--color-on-bar` text; the menu links, the lens select and the theme select become round keys (`--key` high, `--radius-full`, `--color-bar-key` fill), the current screen's key in `--color-on-bar` with bar-coloured text, as on the boards. The structure and behaviour in `docs/app.md` stay, including the lens slot that keeps its size.

- [ ] **Step 3: The inbox count.** `App.tsx` computes `uncategorisedCount` over the lens's rows when the store is ready and passes it down; `Menu` shows it after "Inbox" with a signal dot when it is above zero, and nothing when it is zero or null. The count is text, so the dot never carries the meaning alone.

- [ ] **Step 4: The active-filter dot.** A filter that is on, in `FilterBar`, carries a signal dot before its label.

- [ ] **Step 5: Verify.** `npm test`, `npm run typecheck`, `npm run lint` pass. `npm run dev`, then with Playwright at 360 and 1280 px wide, in light and dark: the bar reads as the boards' charcoal bar, the mark is in it, the inbox key shows its count and dot, an active filter shows its dot, the menu still opens and closes on a narrow bar, the favicon shows the key.

- [ ] **Step 6: Commit:** `feat(client): the calculator's bar, the = mark and the signal dots`

### Task 5: Every screen at the new density, with British dates and amounts

**Files:**

- Modify: the CSS modules of `inbox/`, `transactions/`, `rules/`, `categories/`, `login/`, `ui/` (Sheet, controls), and `app/` (SaveStatus)
- Modify: the display sites of dates and amounts: `inbox/InboxCard.tsx`, `transactions/RowList.tsx`, `transactions/TransactionSheet.tsx`, `transactions/DatedRuleSheet.tsx`, `transactions/FilterPanel.tsx` (month options), `transactions/FilterBar.tsx`, `transactions/Transactions.tsx`, `rules/Preview.tsx`, and any other `formatAmount` caller

**Interfaces:**

- Consumes: Task 1's `formatAmount`, `formatDate`, `formatShortDate`, `formatMonth`; Task 2's tokens.

- [ ] **Step 1: Dates.** Rows and previews show `formatShortDate(date, thisYear)`, with `thisYear` read from the clock where the screen is rendered; the sheet shows `formatDate`; month options show `formatMonth`; the inbox card's line uses `formatShortDate`.

- [ ] **Step 2: Amounts.** In rows where both directions appear (the table, previews, the dated-rule sheet): `{ symbol: false, sign: "always" }`, and an income amount in `--color-in`. A figure that stands alone (the inbox card, the sheet, a group total, the selection total, a filter chip): the default form with the euro sign.

- [ ] **Step 3: Density and shape.** Within each screen's existing layout: rows at `--row` on a wide screen and two lines (counterparty and amount over date and category) on a narrow one, rules between rows in `--color-rule`, lists and tables on `--color-panel` with `--radius-panel`, keys at `--key`, fields with `--color-field-edge` and `--text-input`, no shadows. Any hit area below `--hit-min` is grown to it.

- [ ] **Step 4: Verify by eye.** `npm run dev`, then Playwright screenshots of the login, inbox, transactions (with a filter on and a sheet open), rules (the editor and its preview) and categories, at 360 and 1280 px, light and dark, compared against the boards on the "Braun calculator" page of the household's design canvas. Walk each screen's error path (a refused login, a failed save, an invalid amount): a signal dot and ink words show. `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check` pass.

- [ ] **Step 5: Commit:** `feat(client): every screen at the new density, with British dates and amounts`

### Task 6: The copy, in the voice

**Files:**

- Modify: `client/src/copy.ts`
- Create: `client/src/copy.test.ts`

- [ ] **Step 1: Write the failing test** `copy.test.ts`: it reads `copy.ts` as text, strips comments, collects every string and template literal, and asserts none contains `!` or a character matching `/\p{Extended_Pictographic}/u`.

- [ ] **Step 2: Run `npm test`.** Expected: pass or fail depending on today's strings; if it passes, add a deliberate `"Done!"` to see it fail, then remove it.

- [ ] **Step 3: Rewrite every string** in the voice and in British English, keeping every key and every function's parameters: facts first and few words, no praise or blame, as of when where it matters, judgement only where the household asked for one. The spec's examples set the register. A glyph the test refuses is replaced by a drawn icon in the component, not by another glyph.

- [ ] **Step 4: Verify.** `npm test` passes, including the tests that match copy; read the result once by eye on the screens of Task 5.

- [ ] **Step 5: Commit:** `feat(client): every string in Money's voice, in British English`

### Task 7: Android: the launcher icon and the bar

**Files:**

- Modify: `android/app/src/main/res/drawable/ic_launcher_foreground.xml`, `res/mipmap-anydpi/ic_launcher.xml`, `res/values/colors.xml`, `res/values-night/colors.xml`, `android/app/src/main/kotlin/io/github/branneman/money/MainActivity.kt`
- Create: `android/app/src/main/res/drawable/ic_launcher_monochrome.xml`

- [ ] **Step 1: The icon.** Background: the bar's charcoal `#262626` as `icon_background`. Foreground: the yellow key with its `=`, inside the safe zone (the middle 66 of 108). Monochrome: the key's outline and the `=`. The yellow is the same value as `--color-signal`.

- [ ] **Step 2: The colours.** `colors.xml` (light and night): `surface` the ground, `text` the ink, `border` the field edge, `button_pressed` the panel, and a new `bar` (`#262626` light, `#0F0F0F` night).

- [ ] **Step 3: The system bars.** The status bar's strip shows `bar` with light icons in both themes; the navigation bar's strip shows `surface` with icons following the theme, as now. `applyTheme` sets both.

- [ ] **Step 4: Verify.** `android/toolchain.sh`, `. android/loadenv.bash`, then from `android/`: `./gradlew test lint assembleDebug` passes with no warning.

- [ ] **Step 5: Commit:** `feat(android): the = key as launcher icon, and the bar's colour under the status bar`

### Task 8: The durable docs

**Files:**

- Create: `docs/visual-design.md`
- Modify: `docs/ux-principles.md` (principles 10, 11 and 16, the status line), `docs/app.md` (the frontend principles: touch targets, the typeface, the placeholder copy, colours; the build's licence name), `docs/android.md` (the icon and the status bar), `docs/architecture.md` (status and build order), `docs/specs/2026-12-07-visual-identity.md` (a closing section), `CLAUDE.md` only if a command or layout line it holds changed

- [ ] **Step 1: `docs/visual-design.md`**, flat and undated: the spec's "The identity" section as a durable reference, with the token names from Task 2 next to each colour job, the type scale, and the checklist of what it never does. Linked from `ux-principles.md` and `app.md`.

- [ ] **Step 2: The principles.** 11: British English, settled. 16: the density and touch rule replaces 44/48 px. 10: points to the colour jobs. The status line says when and why.

- [ ] **Step 3: The undo audit.** For each action a tap can take (categorise, skip, save a rule, move a rule, delete a rule, edit or merge a category, mark, log out), whether it can be undone or changed back today. Gaps go into the spec's closing section, not into code.

- [ ] **Step 4: The spec's closing section**, "What moved while building": every place the build departed from the spec, each also written into the durable doc that owns it.

- [ ] **Step 5: Verify.** `npm run format:check` passes; no doc names a bank or the production host.

- [ ] **Step 6: Commit:** `docs: the visual identity as a durable doc, and the principles it changes`

### Task 9: Land it

- [ ] **Step 1:** `git rebase main` in the worktree; the full suite passes there.
- [ ] **Step 2:** Leave the worktree with `ExitWorktree` (`keep`), then in the main checkout: `git merge --ff-only worktree-visual-identity`, the full suite again on `main` (`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, the Android build), then `git push`.
- [ ] **Step 3:** `gh run watch <id> --exit-status`; on a failure, `gh run view <id> --log-failed`.
- [ ] **Step 4:** Tell the user the web client is live within a minute, and that the launcher icon and status bar reach the phones once they push a tag `android-vX.Y.Z` on `main`.
- [ ] **Step 5:** Remove the worktree and delete the branch.
