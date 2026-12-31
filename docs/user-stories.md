# User stories

What the app is for, seen from the two people who use it. [ux-principles.md](ux-principles.md) holds the rules its design follows, and [app.md](app.md) how it is built.

> **Status.** First draft, 2026-11-26, from two separate interviews and from desk research into banking apps, budgeting apps and the frugal and financial-independence communities. The raw material is private and not in this repository. Priorities revised 2026-12-02, after we talked it through together: the first version is the homework our decisions wait on. Revised 2026-12-09 for money moved between our own accounts: two words, D8's definition and D11.

## Two ways of looking

The two of us look at the same money differently. The app serves both ways rather than averaging them.

- **Headroom.** "How much can I still spend before payday?" One number, checked on a phone just before paying, in under a minute. Everything recurring is automated, so what matters is what is left once the costs still to come this month are taken off the balance. Over the longer run: are we getting better or worse, year on year?
- **The plan.** "What is planned this month, what has been paid, what is still coming, and how much should be in the account?" A list, checked most days and compared with the bank's balance. Estimates for costs that vary, such as fuel, are part of the plan. Over the longer run: budgets, and setting money aside for what comes quarterly or yearly.

Both are readings of one thing, **the plan for a period**. Headroom is the plan reduced to one number; the plan is headroom with its working shown.

We both want:

- one pile of money, divided by decisions we make together;
- months that run from payday to payday;
- the next twelve months in view;
- savings split into pots with a purpose;
- budgets for what varies, starting from what it actually cost;
- both of us categorising, weekly or monthly, in seconds on a phone;
- a page to review the month together, and a yearly money review.

Neither of us wants notifications, digests or a chat interface.

## Words

| Word                     | Meaning                                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lens**                 | Whose money a screen shows: one person's own accounts, or the shared ones.                                                                                                                                       |
| **Period**               | A month from payday to payday. Each lens has its own.                                                                                                                                                            |
| **Plan**                 | What a period is expected to hold: fixed costs with the day they're due, estimates for costs that vary, expected income.                                                                                         |
| **Still to come**        | What remains of the plan from today until the end of the period.                                                                                                                                                 |
| **Headroom**             | The balance minus what is still to come.                                                                                                                                                                         |
| **Pot**                  | Savings set aside for a purpose, kept on paper in the app.                                                                                                                                                       |
| **Source**               | The budget or pot a cost is paid from. Day-to-day spending has its budget; any other cost names its source.                                                                                                      |
| **One-off**              | A transaction marked as not part of normal spending, so comparisons leave it out.                                                                                                                                |
| **Between own accounts** | A transfer between two accounts with the same owners, such as into the shared savings. Neither spending nor income, anywhere.                                                                                    |
| **Between us**           | Money between the household's own lenses: a contribution to the shared accounts, a loan from the shared savings to one of us, its repayment. In a lens, a line of its own; across the household, it cancels out. |

## The first version: homework

Most of our decisions wait on knowing what the past actually cost. The first version answers those questions; the screens for daily use come after it.

| Waiting to be decided                                        | What we need to see first                                        | Stories        |
| ------------------------------------------------------------ | ---------------------------------------------------------------- | -------------- |
| A monthly amount to set aside for irregular and yearly costs | A year of them, totalled, to divide by twelve                    | B1, B3, E4     |
| A grocery budget                                             | What groceries cost per month, on average, over the last year    | D1, D2         |
| A budget for the summer holiday                              | What the last few summer holidays cost, each in total            | E5             |
| Whether to spend less, and on what                           | All savings goals and irregular costs, next to a year's spending | C1, C2, B1, D2 |
| What is personal and what is shared                          | Spending per category over the last year, and per month          | D2, E4         |
| How to plan for income that varies                           | What that income has actually been, month by month               | D10, C5        |

All of it needs a year or more of history, categorised (E11), with one-offs marked (D5) and refunds netted (E8).

## Stories

Each story has an identifier, a priority and a source.

- **Priority:** _first_ means the homework version above, _now_ the first version we use daily, then _next_, then _later_.
- **Source:** _both_ means both of us asked for it, _one_ means one of us did, _research_ means it came from the desk research.

### A. This period

- **A1. Headroom.** Before paying for something, I see how much I can still spend in this lens until the end of the period, so I can decide in seconds. Tapping the number shows the sum behind it. _Now; one, research._
- **A2. Still to come.** I see this period's plan as a list. Each fixed cost shows the day it's due and whether it has been paid, each estimate shows how much of it is used so far, and the list ends with a total of what is still to come. _Now; both._
- **A3. What the account still needs.** I see how much the account still has to hold to cover the rest of the plan, next to the latest known balance. A difference between the two points at something unplanned. _Now; one._
- **A4. Estimates.** I can plan a cost that varies as an estimate, such as fuel as a price per tank times the number of tanks this month, and adjust it as the month goes on. _Now; one._
- **A5. Paid, automatically or by hand.** A planned item is matched to its payment automatically once the payment is booked. I can also mark it paid myself before then. _Now; one. Open: is automatic matching enough?_
- **A6. Days left.** A period shows how many days are left. In the shared lens it also shows what that leaves per day for groceries and outings. _Now; both._
- **A7. A period per lens.** The shared period starts on the day our contributions arrive. A personal period starts on that person's payday, including pay that doesn't come monthly. _Now; both._
- **A8. Budgets for what varies.** We set a budget for the categories that vary, such as groceries, eating out and takeaway, and see how much of each is used so far. Each budget starts from what the category cost per month over the last year (principle 18), and we move it from there. _Now; both._
- **A9. Income that varies.** When my income varies from month to month, I see my expected income for the coming months next to my personal plan, so a lean month is planned for rather than absorbed. _Now; one. Open: estimated from past months, or entered?_

### B. The year ahead

- **B1. Twelve months ahead.** We see the next twelve months, one month at a time, so the rich and the poor months are visible before they arrive. It shows:
  - the costs that come quarterly or yearly, found in our history and confirmed by us (What recurs finds them and holds the confirmed list; the twelve months ahead are not built yet);
  - the big costs we have planned;
  - the lumps of income we expect.

  _First; both._

- **B2. Will we have it then?** We enter a planned cost ("a new fridge in June") or an expected income ("holiday pay in May") and see whether the pot it is paid from will hold enough on that date. _Now; both._
- **B3. What to set aside each month.** For each irregular cost we see what it cost over the last year, and what it takes per month to have it ready in time. The total for all of them together is the monthly amount to set aside. _First; both, research._ Answered by What recurs ([app.md](app.md)): each cost's year and month, the list's total, and the costs we choose to save for.
- **B4. Review what recurs.** Once a year we go through everything that recurs, with its yearly total and its latest change, and mark the optional ones to reconsider. Part of the yearly review (G2). _Next; both._

### C. Pots

- **C1. Pots on paper.** We divide our savings into pots with a purpose, such as a buffer, irregular costs and goals, and see each pot's balance. Money that isn't in any pot is shown as unallocated. _First; both._ Answered by Pots ([app.md](app.md)): the savings' balance counted from the archive, the Irregular costs pot made of What recurs and pots of our own, each pot's balance, and the rest as Not in a pot.
- **C2. Saving towards a goal.** For a goal with a cost and a date, I see a savings schedule (monthly amounts and expected lumps, minus planned costs along the way) and whether it is on track. Together, the goals show what all our plans need. _First; one._
- **C3. Every cost has a source.** A cost that isn't day-to-day spending names the budget or pot it is paid from, so nothing comes silently out of the grocery money or the savings. A cost above the amount we agreed to talk about first, with no source yet, waits on the money date's list. The month's review shows which pots were dipped into. _Now; both._ In part: each transfer out of savings names the pot it came from, or waits on Pots until it does ([app.md](app.md)); budgets, the money date's list and the month's review come with daily use.
- **C4. A buffer target.** We set a target for the buffer, for example a number of months of costs, and see how far along it is. _Next; one._ In part: a pot of our own fills up to an amount we set, and shows when it is full ([app.md](app.md)); a target in months of costs is not built.
- **C5. A buffer for income that varies.** Whoever has income that varies keeps a pot in their own savings for lean months, and sees how many lean months it would cover. Filling it from the shared savings is a decision, shown as a transfer, not as spending. _Now; both._

### D. Looking back

- **D1. One period by category.** Any past period's income and spending, totalled per category, each total opening onto its transactions. _First; both._
- **D2. The big table.** Categories as rows, periods as columns, with totals and the average per month. _First; both._
- **D3. The wall chart.** Income and spending per period over the years, on one chart, as in the book _Your Money or Your Life_. _Now; one._
- **D4. Normal months.** Comparisons with our usual period and with the same period last year leave out what we marked as one-off, such as holiday pay, a new appliance or a holiday. That way they show habits, not lumps. _Next; both._
- **D5. Marking one-offs.** We can mark a transaction as one-off, with a note, so averages aren't swamped by it. _First; both._
- **D6. Better or worse.** Year on year, allowing for inflation: are we spending more on normal things than before? _Later; one._
- **D7. Year in review.** The year in totals, the biggest changes, the one-offs. Part of the yearly review (G2). _Next; both._
- **D8. Savings rate.** The share of income not spent, per period and per year, under a definition shown on screen: income less spending, over income, where in a lens what came in from the other lenses counts with its income. Never a total of transfers into savings, which leaves out what came back out. _Later; one._
- **D9. Search.** I can find when something was last paid and what it cost. _Now; one._
- **D10. Income over time.** For each person, income per month over the last years: each month's total, the average, the lowest months and how often they come. A month opens onto its payments. _First; both._
  - "For each person" across the household, Ours showing both people's income and its low line when either income is flexible, waits on reading a partner's private accounts at arm's length (F2); until then each lens shows its own income group.
- **D11. Moved to savings.** In each lens, per period and per year, how much moved into savings, how much came back out, and the difference. _First; one._

### E. Categorising and trust

- **E1. Seconds on a phone.** Categorising a transaction takes a few taps on a phone, and keeping up takes a few minutes a week. Both of us do it. _First; both._
- **E2. Learning, with its working shown.** Correcting a category sets it by hand, or makes a rule at the end of Common. Extending an existing rule is not offered yet. A suggested category says why it was suggested, so trust can grow over time. _First; both, research._
- **E3. Every number opens.** Any total, estimate or derived number opens onto what it is made of, down to the transactions and the rule that categorised each one. _First; both._
- **E4. Categories with descriptions.** We see all categories with a description of what belongs in each, and can rename or merge them in bulk. Each category belongs to a group: fixed costs, day-to-day, irregular, not spending, or income. The year plan and the monthly set-aside amount are built on those groups. _First; one._
- **E5. Trips and projects.** A trip groups everything it cost across categories, and we can see the total per trip and per year, back over several years. _First; both. Answered: a trip is a document of its own, per owner set, with dates, a category, the categories it takes over on its days, and payments added by hand, so its total includes a booking paid months before. The Trips screen totals each trip and each year, and a payment shows its trip wherever it shows its category._
- **E6. Notes.** A note on a transaction or a period: why something happened, or what we decided. _Next; both._
- **E7. Borrowing from the shared account.** When one of us pays something personal from the shared account, it is repaid: the payment and the repayment are paired and left out of the shared totals, but stay visible. When we decide together that the shared savings take it on instead, it's recorded as that decision, with the pot it came from. _Now; both._
- **E8. Refunds and paybacks.** A refund, or a friend paying us back, lands in the category of the original cost. _First; both._
- **E9. Unclear card payments.** A card payment whose description is cut short, or names only a payment provider, can be given a note. _Later; one._
- **E10. Necessary or a free choice.** Each category can be marked as necessary or a free choice, to show what a month with no frills would cost. _Later; open._
- **E11. Catching up on the past.** The first version starts with a year or more of history to categorise. Most of it goes by rules in bulk: one correction categorises every similar transaction, and the list of what's left visibly shrinks. _First; both._

### F. Lenses and privacy

- **F1. Lens switch.** At the top of every screen I switch between the lenses I may see, and the whole screen follows. _First; both._
- **F2. The other's accounts, at arm's length.** I see the totals and insights from my partner's private accounts: per category, per month, per trip, their income over time. Their transactions are one deliberate step further: before showing them, the app explains that this is possible but not what the view is for, so a present can be bought from one's own money without showing up the same day. _First; both._
- **F3. My own start page.** Each of us chooses what our start page shows. _Next; one._
- **F4. Summary across lenses.** One screen summarises the lenses I can see. Any detail needs a lens. _Later; one._
- **F5. Logging in.** Logging in is a password manager's job: the login screen is built for autofill, not for typing. A login lasts a week, so on a phone it is rare. _First; settled by the server._

### G. Together

- **G1. Money date.** A page for going through the period together: what's new since last time, what's uncategorised, costs still without a source, what stood out, which pots were dipped into, and our notes. _Now; both._
- **G2. Yearly review.** A page for our yearly money review: the year in totals (D7), what recurs and what to reconsider (B4), the categories to tidy up, and the pots and goals for the year ahead. _Next; both._

### Later, or not at all

- **Financial independence:** how early can we stop working, and what would have to change each month? _Later._
- **Net worth over time:** not for now, because it needs data from outside the archive.
- **Purchases in hours of work:** one of us yes, one no. If it comes, it's a personal setting. _Later._
- **Not wanted:**
  - who put in what: our money goes on one pile, so contributions aren't compared, and income per person is shown only to plan for income that varies (D10);
  - digests, and any notification other than an opted-in reminder (principle 6);
  - questions in plain language;
  - comparisons with other households;
  - taking over the bank app's job of showing the live balance.

## What this asks of the architecture

What the server and the client's foundation already settle, and what is left for the screens' slices.

Already settled, and the stories fit it:

- **Categorising comes first.** Nearly all of the first version needs categories, over a year or more of history, so the build order in [architecture.md](architecture.md) has categorising as the first of the screens' slices.

- **What the app writes.** [app.md](app.md) expects budgets, pots, a year plan and per-person settings, written by the server alone, with stale saves refused. The stories add a few more of the same kind: plans with estimates and expected income, notes, one-off marks, paid marks and the source of a cost. Whether they are small JSON documents or SQLite is decided with the screens.
- **Lenses.** A person sees only the accounts that name them as an owner. One owner makes an account private, two make it shared. That is principle 12.
- **Instant.** Filtering, sorting and grouping run in the browser, over a view the server has already cut to the person's lens. That is principle 9.

Still open, for the screens' slices:

- **History, as far back as there is data.** Accounts' histories start at different dates: one person may have exports going back years, the other not. A total over several accounts is then only complete for the months every one of them covers. The proposal is one mechanism for all of it. Each account covers the months from its first transaction to its last fetch or its closing; an optional date the account opened marks the months before its data as a gap, not as an account that didn't exist yet. A month an insight can't fully cover shows as incomplete, with the account that's missing, never as a number, and an average uses complete months only and says how many.
- **Reading the other's accounts (F2).** Decided: a person may read their partner's private accounts. Today, seeing an account and owning it are the same thing in the configuration, so an account needs readers besides its owners, and the server sends a reader the account's transactions as it does an owner's. The step before the transactions is the screens' courtesy, not a lock.
- **Balances.** Headroom, A3 and the pots' balances need current balances, and the archive holds transactions only. Either the sync also stores balances, or a starting balance is entered by hand, or the app shows only what is still to come and leaves the balance to the bank app.
- **Freshness.** The sync runs nightly, so today's spending is missing until tomorrow. Marking items paid by hand bridges the day, and screens say which night their data is from. This matters for daily use, not for the homework.
- **Where a period starts.** Each lens has its own start, either configured or found by a rule matching the salary or the contribution. The homework can begin with calendar months for yearly totals, but per-month averages should follow the same periods as daily use.
- **Card payments.** Headroom is only right if every card in use reaches the archive.
