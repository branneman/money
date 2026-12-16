# Richer fixtures for looking back

The synthetic household in `fixtures/` was written for the inbox, the transaction table and the rules. Looking back adds four screens that read time and kind, not single rows: Totals, one-offs, the wall chart, and income over time. Over the current fixtures, the four screens show the following.

- **Empty months at the end.** The archive ends on 6 October 2026, but `npm run dev` uses the real date. October and November read €0. Mila's income reads as flexible, with "Lowest: €0 in November 2026", and both wall chart lines dive at the end.
- **No flexible earner.** Tom owns no account of his own. So steady and flexible income can't be seen side by side, and the lowest-month line appears only because of the gap.
- **Lines that never cross.** The wall chart's finding always reads "in every month shown". "Since March 2025" is never seen.
- **Thin one-offs.** Two marks, both in Ours, one of them the yearly holiday booking. Mine has none, and no income month carries one.

This slice makes the fixtures tell a household's story that exercises every case of those screens, and pins the date the development server's client lives on.

## Goals

- **The date.** `npm run dev`'s client believes it is the morning after the archive's last night, as the demo film already does. No empty trailing month appears, however old the fixtures get.
- **A longer history.** It starts in January 2019, mid-month as now, so about 94 months are shown. That tests the charts' density on a phone and the cost of a long history.
- **Two kinds of earner.** Mila stays salaried, with holiday pay in May and a year-end payment in December: steady, with no lowest-month line. Tom gets his own account as a freelancer: flexible, with the line at his leanest month.
- **Lines that cross.** Tom's wall chart crosses, during a lean stretch. Ours crosses too, when large one-offs are paid. Leaving out one-offs in Ours removes the crossing.
- **One-offs that are one-offs.** Each lens has some, at least one of them in income, some with a note and some without.
- **Rules for Tom.** Tom's own transactions mostly have categories, and a realistic remainder waits in his inbox.
- **What depends on the fixtures keeps working.** That covers the demo film, the fixture tests and the docs.

## Non-goals

- **Ours showing both people's income.** That is F2 (docs/user-stories.md). Ours' Income stays as the joint accounts make it.
- **No change to the app's behaviour.** The date pin is in the development build only. The production build never contains it.
- **No change to the demo film's story** beyond the counts it waits for, and its closing line, which still says looking back "comes next".

## Anti-goals

- **Real data, or a shape copied from it.** CLAUDE.md's data rules hold in full. Every name, IBAN, employer and client is invented, and every IBAN has check digits `00`. No bank is named. Real merchant names are allowed, as `docs/testing.md` already allows, and every new counterparty is added to `fixtures/counterparties.ts` on purpose.
- **A fixture tuned to a test until it stops looking like a household.** The story comes first. The tests check that the story holds.

## The design

### The pinned date

- **One constant.** The fixtures own "the morning after the last night": the day after `END`, at 07:30 UTC. It is exported from the fixtures (not a literal in each script), and `scripts/demo/record.ts`'s `DEMO_NOW` becomes that constant.
- **The dev build pins the date.** `npm run dev` builds the client with that instant pinned. A banner at the head of the development bundle shifts `Date` the way `scripts/demo/page.js` does: an offset, so time still runs. `client/build.ts` takes the instant as an explicit option of the watch build. A pure function renders the banner, and a test covers it. A test also holds that the production build options carry no banner.
- **The server's clock is not pinned.** Marks and edits made while developing are stamped with the real date. That is acceptable in development.
- **Refreshing the copied app data.** `npm run dev` now copies any fixture document that `tmp/dev/app-data/` lacks, every run, never overwriting one that exists. `npm run dev -- --fresh` replaces the copied documents with the fixtures' own, keeping the session secret. A dev server started over old copies prints one line saying `--fresh` brings in the new fixtures.

### A longer history

- **`START` moves to 12 January 2019.** It still starts mid-month, an awkward case kept on purpose. The year tables (salary, health premium, energy advance) gain 2019 and 2020, continuing their trends.
- **2019** has a trip abroad. Its merchants are new, invented or real, and are added to the counterparty list.
- **2020** has no trip abroad. A week in the Netherlands replaces it. From mid-March to the start of June 2020, and from mid-October 2020 to early June 2021, restaurants and bars take nothing, and takeaway is more frequent. That dip in spending is visible on the wall chart and in Totals.
- **Everything else stays the same.** The switch to the second bank, the API's reach, the history export's cut-off and the outages are unchanged. Regenerating changes every transaction's amounts and ids, because the random sequence starts earlier. That is expected.

### Tom, a freelancer

- **Tom's account.**
  - A new personal account at `bnka`, held by "T. Bakker", with an invented IBAN with check digits `00`.
  - Owned by `tom` alone, so Tom gains the lens `tom` beside `mila+tom`.
  - It reaches the archive the way Mila's `bnka-personal` does: the history export up to its cut-off, then the API.
  - The API reaches it through Tom's own consent: `bnka` lists both consents, and the account names `tom`'s.
  - The comment that everything is fetched through one person's consent changes to match.
- **His income.**
  - Payments from three or four invented clients, each a "B.V." with an invented IBAN.
  - Invoices are paid two to eight weeks after the work, in irregular amounts.
  - Some months have two payments and some none.
  - A lean stretch in 2023, roughly February to September, has little work. A large project payment comes in 2025.
  - Over the twelve months before the pinned date, his income must fail the steady rule: fewer than three quarters of the months within 5% of their median.
- **His spending.**
  - His own lunches, bars, clothes and phone.
  - A software subscription.
  - Quarterly VAT to the Belastingdienst.
  - From his account: the monthly household contribution, which replaces the transfer from an outside IBAN today, and a bike (below).
  - During the lean stretch, his spending outruns his income for long enough that the 12-month averages cross.
  - His account starts with a buffer, so the story never needs money he does not have. Balances never reach the archive.
- **Losing a case.** Tom now has two lenses. The case of a person with one lens leaves the fixtures. The server's test world covers it, and `docs/app.md` says so where it lists the fixture logins.

### One-offs

The one-offs are generated events, then marked in the app data.

- **Ours.**
  - A replacement car in 2023, bought from a garage.
  - A kitchen in 2025: a deposit, payment on delivery, and a fitter.
  - Both are funded by a transfer from the joint savings, which must hold enough beforehand. The generator can save toward them.
  - Together they are large enough that Ours' 12-month spending average rises above what comes in for a while.
- **Mila.**
  - A laptop in 2022.
  - A gift from her parents in 2024, from an invented parent's account: income.
- **Tom.** A bike in 2025.
- **The marks.**
  - The app data marks each of these: in Ours the car and the kitchen payments, in Mila's set the laptop and the gift, in Tom's set the bike.
  - Some have notes and some don't, so the counterparty fallback shows.
  - The yearly holiday booking is not marked, and neither is the old lawnmower.
  - Each mark is stamped by a person of the set, at an instant before the pinned date.

### Categories, rules and preferences

- **Categories.**
  - "Freelance income" joins the income group, beside "Salary".
  - "Gifts received" joins it too.
  - Categories for anything new that has no fitting category today, kept few: VAT fits "Taxes and levies", the software "Memberships and giving" or a new "Subscriptions", at the builder's judgement.
- **Rules.**
  - A new `rules/tom.json`.
  - Updates to `mila.json` and `mila+tom.json` for new merchants.
  - Each set still categorises over half of its transactions and leaves a good deal to do, as `fixtures/app-data.test.ts` already holds.
- **Preferences.** `preferences/tom.json` names a default account for `tom`.

### Tests that hold the story

Each is pinned by a test over the generated archive or the generator. The tests compute from the generator's events or the archive's records, never from client code.

- **Mila's salary** over the twelve complete months before the pinned date passes the steady rule.
- **Tom's client payments** over the same months fail the steady rule.
- **Tom's 12-month averages** of money in and money out cross at least once.
- **Ours' averages**, which ignore transfers between its own accounts, cross at least once with the one-offs and never without them.
- **2020** has no card payment abroad, and the lockdown months have no restaurant or bar payment.
- **The one-offs** of each set mark transactions of that set, and at least one marked transaction is income.
- **The existing invariants** all still hold: every transfer between own accounts appears on both, IBANs, the counterparty list and the rest.

### What depends on the fixtures

- **The demo film.**
  - `scripts/demo/story.ts` waits for counts ("493 left", "412 left"). They change to the new archive's counts, and the film is recorded locally to prove it (Chrome and ffmpeg are on this machine).
  - The closing line becomes "Pots and a plan for the year come next.", checked by its copy test.
- **The docs.**
  - `docs/testing.md`'s description of the archive: the transaction count, the year files and the accounts.
  - `docs/app.md`'s fixture logins: Tom now has two lenses.
  - `docs/demo.md` where it names the date.
  - The changes to `npm run dev` go in `docs/app.md` or `docs/testing.md`, wherever `npm run dev` is described.

## Left to the builder

- Invented names (clients, the parent, the garage, the kitchen company), amounts and exact months.
- These must keep to the shapes above: the lean stretch, the cross, the steady and flexible split, and funding from the savings.
- How the generator is split, if household.ts grows past reading: for example, Tom's life in its own module.

## What moved while building

What this slice settled is now in the durable docs: the archive and the household's story in [testing.md](../testing.md), `npm run dev`'s pinned date, `--fresh` and the fixture logins in [app.md](../app.md), and the film's counts and pinned date in [demo.md](../demo.md).

Built differently from the spec, or settled where the spec left it open:

- **The pin is an option of the watch build only.** `MORNING_AFTER` is exported from `fixtures/household.ts` beside `END`. `client/build.ts` takes it as `pinnedNow`, which only `watchClient` passes, so the production build's options carry no banner. The hint that `--fresh` brings in the new fixtures compares only the copied `categories.json` with the fixtures'.
- **The history starts on Saturday 12 January 2019**, the first day a card purchase books. The 2019 trip is a fortnight in L'Estartit, Spain, and 2020's week at home is in Valkenburg, each with its own merchants. The values for working from home now hold from the first lockdown to the end of 2021, and the March energy settlement starts in 2020. With two more years, the joint savings pass their threshold earlier and hold money from 2021.
- **The event builders moved to `fixtures/events.ts`**, beside `hash` and `makeRng`, because `household.ts` calls Tom's life in `fixtures/freelance.ts`, and both need the builders. Tom draws from his own random stream, as do the one-offs, so neither moves the household's amounts.
- **Tom has four clients**, invoices with 21% VAT, and quarterly VAT returns that subtract the VAT on his phone and software. His story leaves out provisional income tax on purpose: his balance is never shown, and a realistic monthly payment would silently change his wall chart's finding. So his balance only grows.
- **Savings interest is credited on the year's last business day**, for that year, in place of on 2 January for the year before. January's interest put one of Mila's months outside the steady rule's 5%. December is already off the median through the year-end payment, so Mila's income is steady with ten of twelve months, a margin of one.
- **The one-offs are funded by saving toward them.** From February 2019 to May 2025, Mila and Tom each send €250 a month by standing order to the joint savings ("Sparen auto", then "Sparen keuken"), and each joint one-off is preceded by a transfer from the joint savings the day before. Raising the contributions to the joint account would have kept rising through 2026 and taken Tom's last margin close to zero. Without this, Ours' averages already crossed in 2020 and 2024 with no one-off.
- **Mila is never overdrawn.** Her starting balance and her monthly balancing moved, and a test holds it, as one holds it for Tom.
- **No "Subscriptions" category.** Tom's software stays in "Memberships and giving", and his VAT in "Taxes and levies". The car is in Transport and the laptop in Home and garden, whose descriptions widened, to keep categories few. The holiday booking and the lawnmower are no longer marked.
- **Tom's rules leave two bars to his inbox**, so his wall chart touches once more, in the window ending June 2024, before the lines part. The finding at the end is unchanged.
- **The tests that hold the story come in two kinds.** `fixtures/archive.test.ts` holds it over the generator's events and the archive's records. `fixtures/app-data.test.ts` holds the same split and crossings over the categorised rows, as the screens count them.
- **The film's counts are 570 and 473**: "Most from one counterparty" in Ours is still Kruidvat, and one choice of Groceries takes 97. The rest of the story finds what it looks for unchanged.
- **CLAUDE.md's layout** does not yet name `fixtures/events.ts` and `fixtures/freelance.ts`; `docs/testing.md` does.
