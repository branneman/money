# UX principles

The rules the app's design follows. When a design choice is unclear, these decide it, and when one of them turns out wrong, it is changed here first. The stories they serve are in [user-stories.md](user-stories.md).

> **Status.** First draft, 2026-11-26. It comes from two separate interviews and from desk research into banking apps, budgeting apps and the frugal and financial-independence communities. The raw material is private. Revised 2026-12-02, after we talked it through together, and for reading each other's accounts.

## What it shows

1. **One plan, read two ways.** The plan for a period is the central object. Headroom (one number) and the list of what is still to come (each item with its status) are two readings of the same plan. They can never disagree, because they are never computed separately. _Why:_ one of us asks for a number before spending, the other keeps the month as a list, and underneath it is the same sum.
2. **Payday months, one per lens.** A period runs from payday to payday, and each lens has its own start. The calendar month is never the default. _Why:_ we both think this way, and calendar months are the most-cited complaint against otherwise good insight screens.
3. **Think in years.** The next twelve months are a screen of their own. Irregular costs are planned for, not absorbed when they arrive. _Why:_ what surprises us is predictable, and it comes back every year.
4. **Every euro has a job, and every cost a source.** Savings are split into pots, and a cost outside the day-to-day budget names the budget or pot it is paid from. Taking money from savings is a visible decision about which pot, not a silent fallback. _Why:_ an unsplit savings account answers neither "do we have enough?" nor "where did it go?", and a cost that quietly comes out of the grocery money hides both the cost and the overspend.
5. **Habits, not lumps.** Comparisons leave out whatever is marked one-off. _Why:_ holiday pay, holidays and repairs swamp every average, and what we want to compare is everyday spending.
6. **Quiet.** No digests or nudges. The app is opened, not pushed, and sync health is watched elsewhere. If an Android app later makes notifications possible, each one is opted into, is a reminder rather than news (for example, "a few transactions are uncategorised"), and carries no bank data. _Why:_ neither of us wants notifications, the research favours a calm, scheduled look over alerts, and the one reminder either of us could see a use for is a reminder to keep categorising.

## How it shows it

7. **A number first, a list underneath, a chart for the long run.** A screen leads with one number when one number answers the question, and a list or table explains it. Charts are for comparing many periods, not for reading this month. Bars and lines, no pies. _Why:_ one of us wants the number, the other the list, and we both find charts useful only over a longer span.
8. **Every number opens.** Any total, estimate or derived number opens onto what it is made of, down to the transactions and the rule that categorised each one. Derived figures such as a savings rate show their definition. For the other's private accounts, the last step, to the transactions, asks first (principle 13). _Why:_ trust comes from being able to look, and a number that can't be explained gets ignored.
9. **Seconds, on a phone.** The everyday questions are answered on a phone in under a minute, categorising takes a few taps, and the interface responds instantly. Larger screens are for the monthly and yearly reviews. _Why:_ we both check daily, on a phone, briefly.
10. **Calm, without judgement.** Neutral colours and neutral words. Going over a budget is a fact, not an alarm. Nothing compares the two of us unless asked. _Why:_ money is a sensitive subject, and visibility can make people feel they have to justify themselves.
11. **The household's own words.** Categories carry the names and descriptions we give them. Whether the interface itself also speaks Dutch is still open.

## Whose money it shows

12. **Lenses follow accounts.** Whose money a screen shows is chosen once, at the top. Personal accounts belong to one person and shared accounts to both. Transactions are not tagged one by one as mine, yours or ours. A summary may span lenses, but any detail needs one. _Why:_ we already separate our money by account, and mixing personal and shared transactions hides both.
13. **Private, but not secret.** Each person's own accounts are theirs. The other sees their totals and insights, and the transactions behind them only after a deliberate step that says this isn't what the view is for. _Why:_ insight into each other's money helps us plan together, and a present bought from one's own money shouldn't show up the same day. Spending that has to be defended item by item isn't one's own.

## How it behaves

14. **Automatic where it can be, by hand where it matters.** Matching, recurring-cost detection and categorising are automatic, and show their working. Estimates, planned costs, expected income, pots and paid marks can always be set by hand. _Why:_ one of us reconciles by hand today and values it, the other wants the system to learn, and both want to see what it guessed.
15. **Say what is known, and as of when.** The data is as of the last nightly sync, and screens say so. A month whose history is incomplete for the accounts it needs is shown as incomplete, never as a number. The bank app stays the place for the live balance. _Why:_ an app that pretends to be live gets distrusted the first time it isn't.
16. **Respect the reader.** Text follows the reader's font size and zoom, and everything scales with it. Layouts flex from a narrow phone to an ultra-wide screen. Dark and light follow the device, with an override that is remembered per device. Touch targets are at least 44px and aim for 48. Motion respects reduced-motion. When something fails, the interface falls back rather than breaking. _Why:_ an accessibility philosophy one of us already follows elsewhere, and two people who don't share a theme.
17. **Built for the ritual.** The shared moments, a monthly review and a yearly money review, each have their own page, rather than being reports put together each time. _Why:_ we both want to look at it together, and a page made for the occasion keeps that moment short and good.
18. **Numbers start from history.** A budget, a monthly set-aside amount or a target is proposed from what the past actually cost, with its working shown, and then moved by a decision. Nothing starts as a wish. _Why:_ we found we can't agree on a number until we've seen the past, and a starting number that is nobody's opinion is easier to agree on.
